'use strict';

const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const { join } = require('node:path');
const { PrismaClient, Role } = require('@prisma/client');
const bcrypt = require('bcryptjs');

class BootstrapError extends Error {}

async function provisionAdmin(prisma, { name, email, password }, additional) {
  name = name.trim();
  email = email.trim().toLowerCase();
  if (!name || name.length > 120) throw new BootstrapError('Enter a name of 1–120 characters.');
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BootstrapError('Enter a valid email address.');
  }
  if (email.endsWith('@polyhub-demo.test')) {
    throw new BootstrapError('Use a real mailbox outside the PolyHub demonstration domain.');
  }
  if ([...password].length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new BootstrapError('Use at least 12 characters and at most 72 UTF-8 bytes for the password.');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(421906, 1)`;
    const existingAdmin = await tx.userRole.findFirst({ where: { role: Role.ADMIN }, select: { id: true } });
    if (existingAdmin && !additional) {
      throw new BootstrapError('An Administrator already exists. The bootstrap command can only create the first one.');
    }
    if (!existingAdmin && additional) {
      throw new BootstrapError('Use admin:bootstrap to create the first Administrator.');
    }
    if (await tx.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } })) {
      throw new BootstrapError('That email is already registered. Use an address dedicated to administration.');
    }
    const admin = await tx.user.create({
      data: {
        name, email, passwordHash, roles: { create: { role: Role.ADMIN } },
        ...(additional && { emailVerificationRequired: true }),
      },
      select: { id: true },
    });
    await tx.adminAuditLog.create({
      data: {
        actorId: admin.id, action: 'ADMIN_BOOTSTRAPPED', targetType: 'user', targetId: admin.id,
        reason: additional ? 'Additional Administrator created from the local terminal' : 'Initial Administrator created from the local terminal',
      },
      select: { id: true },
    });
    return admin;
  });
}

const createInitialAdmin = (prisma, account) => provisionAdmin(prisma, account, false);
const createAdditionalAdmin = (prisma, account) => provisionAdmin(prisma, account, true);

async function main() {
  const args = process.argv.slice(2);
  const additional = args.length === 1 && args[0] === '--additional';
  if (!process.stdin.isTTY || !process.stdout.isTTY || (args.length && !additional)) {
    throw new BootstrapError('Use npm run admin:bootstrap or npm run admin:create in an interactive terminal. Enter credentials only at the prompts.');
  }
  if (!process.env.DATABASE_URL) process.loadEnvFile(join(__dirname, '..', '.env'));
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) process.stdout.write(chunk, encoding);
      callback();
    },
  });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  terminal.on('SIGINT', () => process.exit(130));
  async function hiddenQuestion(prompt) {
    process.stdout.write(prompt);
    muted = true;
    try {
      return await terminal.question('');
    } finally {
      muted = false;
      process.stdout.write('\n');
    }
  }
  const prisma = new PrismaClient();
  try {
    const name = await terminal.question('Administrator name: ');
    const email = await terminal.question('Administrator email: ');
    const password = await hiddenQuestion('Password (hidden): ');
    const confirmation = await hiddenQuestion('Re-enter password (hidden): ');
    if (confirmation !== password) throw new BootstrapError('The passwords do not match.');
    const createAdmin = additional ? createAdditionalAdmin : createInitialAdmin;
    const admin = await createAdmin(prisma, { name, email, password });
    process.stdout.write(additional
      ? `Additional Administrator created (${admin.id}). Sign in and verify its email to open /admin.\n`
      : 'Administrator created. Sign in to PolyHub and open /admin.\n');
  } finally {
    terminal.close();
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write((error instanceof BootstrapError
      ? error.message
      : 'Administrator creation failed. Check the local database configuration and migration status.') + '\n');
    process.exitCode = 1;
  });
}

module.exports = { createInitialAdmin, createAdditionalAdmin };
