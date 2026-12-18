import { getCurrentUser, signOut } from "aws-amplify/auth";
import { useEffect, useState } from "react";
import { AuthScreen } from "./AuthScreen.tsx";
import { configureAuth, readAwsConfig } from "./config.ts";
import { EarPage } from "./EarPage.tsx";
import { HomeScreen } from "./HomeScreen.tsx";
import { ReceiverPage } from "./ReceiverPage.tsx";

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
  return (
    <main>
      <h1>Heimdall</h1>
      <nav>
        <a href="#/">Home</a> · <a href="#/ear">Ear</a> · <a href="#/receiver">Receiver</a>
      </nav>
      {hash === "#/ear" ? <EarPage /> : hash === "#/receiver" ? <ReceiverPage /> : <Account />}
    </main>
  );
}

function Account() {
  const aws = readAwsConfig();
  if (!aws) {
    return (
      <section>
        <h2>Sign in</h2>
        <p>Sign-in is not configured yet.</p>
        <p>
          The ear works without it: <a href="#/ear">Open the ear page</a>
        </p>
      </section>
    );
  }
  configureAuth(aws);
  return <SignedInArea />;
}

function SignedInArea() {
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
    <>
      {session.state === "loading" && <p>Loading…</p>}
      {session.state === "signedOut" && (
        <AuthScreen onSignedIn={() => setSession({ state: "signedIn" })} />
      )}
      {session.state === "signedIn" && <HomeScreen onSignOut={handleSignOut} />}
    </>
  );
}
