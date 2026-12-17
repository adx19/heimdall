import { getCurrentUser, signOut } from "aws-amplify/auth";
import { useEffect, useState } from "react";
import { AuthScreen } from "./AuthScreen.tsx";
import { HomeScreen } from "./HomeScreen.tsx";

type Session = { state: "loading" } | { state: "signedOut" } | { state: "signedIn" };

export function App() {
  const [session, setSession] = useState<Session>({ state: "loading" });

  useEffect(() => {
    getCurrentUser()
      .then(() => setSession({ state: "signedIn" }))
      .catch(() => setSession({ state: "signedOut" }));
  }, []);

  async function handleSignOut() {
    await signOut();
    setSession({ state: "signedOut" });
  }

  return (
    <main>
      <h1>Heimdall</h1>
      {session.state === "loading" && <p>Loading…</p>}
      {session.state === "signedOut" && (
        <AuthScreen onSignedIn={() => setSession({ state: "signedIn" })} />
      )}
      {session.state === "signedIn" && <HomeScreen onSignOut={handleSignOut} />}
    </main>
  );
}
