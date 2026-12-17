import { getCurrentUser, signOut } from "aws-amplify/auth";
import { useEffect, useState } from "react";
import { AuthScreen } from "./AuthScreen.tsx";
import { EarPage } from "./EarPage.tsx";
import { HomeScreen } from "./HomeScreen.tsx";

type Session = { state: "loading" } | { state: "signedOut" } | { state: "signedIn" };

function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => setHash(location.hash);
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return hash;
}

export function App() {
  const hash = useHash();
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
      <nav>
        <a href="#/">Home</a> · <a href="#/ear">Ear</a>
      </nav>
      {hash === "#/ear" ? (
        <EarPage />
      ) : (
        <Account session={session} setSession={setSession} onSignOut={handleSignOut} />
      )}
    </main>
  );
}

function Account({
  session,
  setSession,
  onSignOut,
}: {
  session: Session;
  setSession: (s: Session) => void;
  onSignOut: () => void;
}) {
  return (
    <>
      {session.state === "loading" && <p>Loading…</p>}
      {session.state === "signedOut" && (
        <AuthScreen onSignedIn={() => setSession({ state: "signedIn" })} />
      )}
      {session.state === "signedIn" && <HomeScreen onSignOut={onSignOut} />}
    </>
  );
}
