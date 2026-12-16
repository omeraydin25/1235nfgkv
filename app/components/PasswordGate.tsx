"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";

const PASSWORD_HASH = "9b46b1d956fc016bada7eeeb0b665ff5c31537144e68b85fc12996b0df8339eb";
const ACCESS_KEY = "mac-tahmin-giris";

export function PasswordGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      setAllowed(sessionStorage.getItem(ACCESS_KEY) === "ok");
    } catch {
      setAllowed(false);
    }
    setReady(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      const bytes = new TextEncoder().encode(password);
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
      if (hash !== PASSWORD_HASH) {
        setError("Şifre yanlış. Tekrar deneyin.");
        return;
      }
      sessionStorage.setItem(ACCESS_KEY, "ok");
      setAllowed(true);
      setPassword("");
    } catch {
      setError("Giriş doğrulanamadı. Lütfen farklı bir tarayıcı deneyin.");
    }
  }

  if (!ready) return <main className="gate-screen"><p>Yükleniyor…</p></main>;
  if (allowed) return <>{children}</>;

  return (
    <main className="gate-screen">
      <form className="gate-card" onSubmit={submit}>
        <div className="gate-mark">⚽</div>
        <p className="gate-eyebrow">ÖZEL ERİŞİM</p>
        <h1>Maç Tahmin</h1>
        <p className="gate-copy">Devam etmek için giriş şifresini yazın.</p>
        <label className="gate-label" htmlFor="access-password">Giriş şifresi</label>
        <input
          id="access-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="30 karakterli şifre"
          autoComplete="current-password"
          required
        />
        {error && <p className="gate-error" role="alert">{error}</p>}
        <button type="submit">Giriş yap</button>
        <p className="gate-foot">Bu oturum boyunca tekrar şifre istenmez.</p>
      </form>
    </main>
  );
}
