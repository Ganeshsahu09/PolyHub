import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import AccountSecurityCard from "../components/AccountSecurityCard";
import { useAuth } from "../context/useAuth";
import { api } from "../lib/api";

export default function ResetPassword() {
  const { logout } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [resendAt, setResendAt] = useState(0);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);

  async function send(event) {
    event.preventDefault();
    if (busy || resendAt) return;
    setBusy(true);
    setError("");
    try {
      setMessage((await api.postPublic("/auth/forgot-password", { email: email.trim() })).message);
      setCode("");
      setResendAt(Date.now() + 60_000);
    }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function reset(event) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setBusy(true);
    try {
      await api.postPublic("/auth/reset-password", { email: email.trim(), code, password });
      logout();
      setPassword("");
      setConfirm("");
      setCode("");
      setComplete(true);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return <AccountSecurityCard icon={KeyRound} title="Reset your password" description="Request a security code for the email address on your PolyHub account.">
    {complete ? <p className="rounded-lg bg-teal-950 p-3 text-sm text-teal-100" role="status">Password updated. Sign in with your new password.</p> : <>
      <form className="space-y-3" onSubmit={send}>
        <label className="block text-sm font-medium" htmlFor="reset-email">Email address</label>
        <input id="reset-email" className="control w-full" type="email" autoComplete="email" required disabled={busy}
          value={email} onChange={event => {
          setEmail(event.target.value); setMessage(""); setError(""); setCode(""); setResendAt(0);
        }} />
        <button className="button-secondary w-full" type="submit" disabled={busy || Boolean(resendAt)}>
          {resendAt ? "Request another code in one minute" : message ? "Request another code" : "Request reset code"}
        </button>
      </form>
      {message && <form className="space-y-3" onSubmit={reset}>
        <p role="status" className="text-sm text-zinc-300">{message}</p>
        <label className="block text-sm font-medium" htmlFor="reset-code">Six-digit reset code</label>
        <input id="reset-code" className="control w-full" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}"
          maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ""))} />
        <label className="block text-sm font-medium" htmlFor="reset-password">New password</label>
        <input id="reset-password" className="control w-full" type="password" autoComplete="new-password" minLength={12}
          maxLength={72} required value={password} onChange={event => setPassword(event.target.value)} />
        <p className="text-xs text-zinc-400">Use at least 12 characters.</p>
        <label className="block text-sm font-medium" htmlFor="reset-confirm">Confirm new password</label>
        <input id="reset-confirm" className="control w-full" type="password" autoComplete="new-password" minLength={12}
          maxLength={72} required value={confirm} onChange={event => setConfirm(event.target.value)} />
        <button className="button-primary w-full" type="submit" disabled={busy}>Set new password</button>
      </form>}
      {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
    </>}
  </AccountSecurityCard>;
}
