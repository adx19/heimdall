import { getCurrentUser, signOut } from "aws-amplify/auth";
import { useEffect, useState } from "react";
import { AuthScreen } from "./AuthScreen.tsx";
import { configureAuth, readAwsConfig } from "./config.ts";
import { EarPage } from "./EarPage.tsx";
import { HomeScreen } from "./HomeScreen.tsx";
import { EarIcon, MarkIcon, ReceiverIcon } from "./icons.tsx";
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

const PAGES = [
  { hash: "#/", label: "Home" },
  { hash: "#/ear", label: "Ear" },
  { hash: "#/receiver", label: "Receiver" },
] as const;

export function App() {
  const hash = useHash();
  const current = hash === "#/setup" ? "#/receiver" : hash || "#/";
  return (
    <>
      <header className="app-header">
        <a className="brand" href="#/">
          <MarkIcon />
          Heimdall
        </a>
        <nav className="app-nav" aria-label="Pages">
          {PAGES.map((p) => (
            <a key={p.hash} href={p.hash} aria-current={current === p.hash ? "page" : undefined}>
              {p.label}
            </a>
          ))}
        </nav>
      </header>
      <main>
        {hash === "#/ear" ? (
          <EarPage />
        ) : hash === "#/receiver" || hash === "#/setup" ? (
          <ReceiverPage view={hash === "#/setup" ? "setup" : "receiver"} />
        ) : (
          <Home />
        )}
      </main>
    </>
  );
}

function Home() {
  return (
    <div className="page">
      <h1 className="visually-hidden">Heimdall</h1>
      <h2>See what your home hears.</h2>
      <p className="lede">
        Spare phones, tablets and laptops become ears around your home. When one hears the doorbell,
        a smoke alarm, a baby crying or the cooker, your phone flashes and vibrates.
      </p>
      <div className="choices">
        <a className="choice" href="#/ear">
          <EarIcon />
          <strong>Ear</strong>
          <span>Put this device in a room to listen for sounds.</span>
        </a>
        <a className="choice" href="#/receiver">
          <ReceiverIcon />
          <strong>Receiver</strong>
          <span>Keep this device with you to be alerted when an ear hears something.</span>
        </a>
      </div>
      <Account />
    </div>
  );
}

function Account() {
  const aws = readAwsConfig();
  if (!aws) {
    return (
      <section className="panel">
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
    <div className="panel">
      {session.state === "loading" && <p>Loading…</p>}
      {session.state === "signedOut" && (
        <AuthScreen onSignedIn={() => setSession({ state: "signedIn" })} />
      )}
      {session.state === "signedIn" && <HomeScreen onSignOut={handleSignOut} />}
    </div>
  );
}
