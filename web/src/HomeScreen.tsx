import type { Home } from "@heimdall/shared";
import { useEffect, useState, type FormEvent } from "react";
import { createHome, getMyHome } from "./api.ts";

type State = { state: "loading" } | { state: "none" } | { state: "ready"; home: Home };

export function HomeScreen({ onSignOut }: { onSignOut: () => void }) {
  const [home, setHome] = useState<State>({ state: "loading" });
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getMyHome()
      .then((found) => setHome(found ? { state: "ready", home: found } : { state: "none" }))
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Could not load your home.");
        setHome({ state: "none" });
      });
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      setHome({ state: "ready", home: await createHome({ name }) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create your home.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      {home.state === "loading" && <p>Loading your home…</p>}
      {home.state === "ready" && (
        <>
          <h2>{home.home.name}</h2>
          <p>Your home was created on {new Date(home.home.createdAt).toLocaleString()}.</p>
        </>
      )}
      {home.state === "none" && (
        <>
          <h2>Create your home</h2>
          <form onSubmit={handleCreate}>
            <label>
              Home name
              <input
                name="homeName"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button type="submit" disabled={busy}>
              Create home
            </button>
          </form>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="button" onClick={onSignOut}>
        Sign out
      </button>
    </section>
  );
}
