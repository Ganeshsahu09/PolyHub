import { useEffect, useState } from "react";
import { MailCheck } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import AccountSecurityCard from "../components/AccountSecurityCard";
import { useAuth } from "../context/useAuth";
import { api } from "../lib/api";
import { signInDestination } from "../lib/workspaces";

const deliveryText = {
  sent: "A six-digit code was sent. Check your inbox and spam folder.",
  failed: "Email delivery failed. Retry in a minute or contact PolyHub support.",
  cooldown: "A code was requested recently. Wait a minute before requesting another.",
};

export default function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, completeSession } = useAuth();
  const [enrollment, setEnrollment] = useState(location.state?.enrollment ?? null);
  const [delivery, setDelivery] = useState(enrollment?.delivery);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resendAt, setResendAt] = useState(() => deliveryText[enrollment?.delivery] ? Date.now() + 60000 : 0);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);

  async function sendCode() {
    setBusy(true);
    setError("");
    try {
      const result = enrollment
        ? await api.postPublic("/auth/email/resend", { token: enrollment.token })
        : await api.post("/auth/email/start", {});
      if (!enrollment) setEnrollment(result);
      setDelivery(result.delivery);
    } catch (err) {
      setDelivery(null);
      setError(err.message);
    } finally {
      setResendAt(Date.now() + 60000);
      setBusy(false);
    }
  }

  async function verify(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const account = completeSession(await api.postPublic("/auth/email/verify", { token: enrollment.token, code }));
      const from = location.state?.from;
      navigate(from === "/workspaces" ? from : signInDestination(account, from), { replace: true, state: { from } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const eligible = enrollment || (user && !user.isDemo && !user.emailVerified);
  return <AccountSecurityCard icon={MailCheck} title="Verify your email" description={eligible
    ? <>Confirm access to <strong className="break-all text-zinc-100">{enrollment?.email ?? user.email}</strong> to secure your PolyHub account.</>
    : user?.emailVerified ? "Your email has already been verified." : "Sign in or create your account to request a verification code."}>
    {deliveryText[delivery] && <p role={delivery === "failed" ? "alert" : "status"} className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-200">{deliveryText[delivery]}</p>}
    {enrollment && <form className="space-y-3" onSubmit={verify}>
      <label htmlFor="verification-code" className="text-sm font-medium">Six-digit verification code</label>
      <input id="verification-code" className="control w-full text-center text-xl tracking-[.35em]" autoComplete="one-time-code"
        inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ""))} required />
      <p className="text-xs text-zinc-400">Codes expire after 10 minutes.</p>
      <button type="submit" className="button-primary w-full" disabled={busy || code.length !== 6}>Verify email</button>
    </form>}
    {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
    {eligible && <button type="button" className="button-secondary w-full" disabled={busy || Boolean(resendAt)} onClick={sendCode}>
      {resendAt ? "Request another code in one minute" : enrollment && delivery !== "not_requested" ? "Resend code" : "Send verification code"}
    </button>}
  </AccountSecurityCard>;
}
