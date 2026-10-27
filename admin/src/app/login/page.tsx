"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { login, type LoginState } from "./actions";
import { Icon } from "@/components/Icon";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary" type="submit" disabled={pending} style={{ height: 40 }}>
      {pending ? "Signing in…" : "Sign in"}
    </button>
  );
}

export default function LoginPage() {
  const [state, action] = useActionState<LoginState, FormData>(login, {});
  const [show, setShow] = useState(false);

  return (
    <main className="login">
      <form className="card login-card" action={action}>
        <div className="brand" style={{ padding: 0 }}>
          <div className="brand-mark">
            <Icon name="chat" size={16} />
          </div>
          <span>DineEase Admin</span>
        </div>
        <div>
          <h1>Welcome back</h1>
          <p className="muted small" style={{ marginTop: 4 }}>
            Enter the admin password to continue.
          </p>
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="pw">
            <input
              id="password"
              name="password"
              type={show ? "text" : "password"}
              className="input"
              autoComplete="current-password"
              autoFocus
              required
            />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow((s) => !s)}>
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </div>
        {state.error && (
          <div className="error" role="alert">
            {state.error}
          </div>
        )}
        <Submit />
      </form>
    </main>
  );
}
