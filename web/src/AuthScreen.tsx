import { confirmSignUp, signIn, signUp } from "aws-amplify/auth";
import { useState, type FormEvent } from "react";

type Mode = "signIn" | "signUp" | "confirm";

const titles: Record<Mode, string> = {
  signIn: "Sign in",
  signUp: "Create an account",
  confirm: "Check your email",
};

export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function finishSignIn() {
    const result = await signIn({ username: email, password });
    if (result.nextStep.signInStep === "CONFIRM_SIGN_UP") {
      setMode("confirm");
      return;
    }
    if (!result.isSignedIn) throw new Error("Sign-in needs another step that is not supported.");
    onSignedIn();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "signIn") {
        await finishSignIn();
      } else if (mode === "signUp") {
        const result = await signUp({
          username: email,
          password,
          options: { userAttributes: { email } },
        });
        if (result.nextStep.signUpStep === "CONFIRM_SIGN_UP") setMode("confirm");
        else await finishSignIn();
      } else {
        await confirmSignUp({ username: email, confirmationCode: code.trim() });
        await finishSignIn();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  function switchTo(next: Mode) {
    setError("");
    setMode(next);
  }

  return (
    <section>
      <h2>{titles[mode]}</h2>
      <form onSubmit={handleSubmit}>
        {mode === "confirm" ? (
          <>
            <p>We sent a code to {email}.</p>
            <label>
              Code
              <input
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          </>
        ) : (
          <>
            <label>
              Email
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={mode === "signUp" ? "new-password" : "current-password"}
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {mode === "signIn" ? "Sign in" : mode === "signUp" ? "Create account" : "Confirm"}
        </button>
      </form>
      {mode === "signIn" && (
        <button type="button" onClick={() => switchTo("signUp")}>
          Create an account
        </button>
      )}
      {mode === "signUp" && (
        <button type="button" onClick={() => switchTo("signIn")}>
          I already have an account
        </button>
      )}
    </section>
  );
}
