const { Prisma } = require('@prisma/client');
const { fulfillmentTransaction } = require('../src/orders/fulfillment-transaction');

test.each(['P2034', 'P2002', 'P2025'])('reports concurrent fulfillment error %s as a conflict', async code => {
  const error = new Prisma.PrismaClientKnownRequestError('Concurrent fixture update', { code, clientVersion: '5.22.0' });
  const work = jest.fn();
  const prisma = { $transaction: jest.fn().mockRejectedValue(error) };

  await expect(fulfillmentTransaction(prisma, work)).rejects.toMatchObject({ status: 409 });
  expect(prisma.$transaction).toHaveBeenCalledWith(work, { isolationLevel: 'Serializable' });
});

test('lets unrelated persistence errors reach the original error handler', async () => {
  const error = new Error('Database connection failed');
  const prisma = { $transaction: jest.fn().mockRejectedValue(error) };

  await expect(fulfillmentTransaction(prisma, jest.fn())).rejects.toBe(error);
});
