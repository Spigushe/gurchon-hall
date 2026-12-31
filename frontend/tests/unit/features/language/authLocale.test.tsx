import Dexie from "dexie";
import createClient from "openapi-fetch";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { paths } from "../../../../src/api-client/schema.d.ts";
import { ApiClientContext } from "../../../../src/app/apiClientContext";
import { AuthGate } from "../../../../src/features/auth/AuthGate";
import { SignUpForm } from "../../../../src/features/auth/SignUpForm";
import { LOCALE_KEY } from "../../../../src/i18n/storage";
import { dbNameForAccount, forgetActiveAccountId, readActiveAccountId } from "../../../../src/offline/vtes/account";

const USER = { id: 701, email: "l@x.fr", username: "lea", role: "user" };

function fakeClient(locale: string | null, bodies: unknown[] = []) {
  return createClient<paths>({
    baseUrl: "http://locale.test",
    fetch: async (request: Request) => {
      if (request.method === "POST") bodies.push(await request.clone().json());
      return new Response(JSON.stringify({ ...USER, locale }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
}

afterEach(async () => {
  cleanup();
  forgetActiveAccountId();
  window.localStorage.clear();
  await Dexie.delete(dbNameForAccount(USER.id));
});

async function signIn(locale: string | null) {
  const reload = vi.fn();
  render(
    <ApiClientContext.Provider value={fakeClient(locale)}>
      <AuthGate reload={reload} />
    </ApiClientContext.Provider>,
  );
  fireEvent.change(await screen.findByTestId("login-email"), { target: { value: USER.email } });
  fireEvent.change(screen.getByTestId("login-password"), { target: { value: "Sup3r$ecret!" } });
  fireEvent.click(screen.getByTestId("login-submit"));
  return reload;
}

describe("sign-in", { timeout: 90_000 }, () => {
  it("applies the account language with one reload, the account remembered first", async () => {
    const reload = await signIn("es");
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1), { timeout: 60_000 });
    expect(window.localStorage.getItem(LOCALE_KEY)).toBe("es");
    expect(readActiveAccountId()).toBe(USER.id);
  });

  it("changes nothing when the account has no language", async () => {
    const reload = await signIn(null);
    expect(await screen.findByRole("navigation", { name: "Navigation principale" }, { timeout: 60_000 })).toBeVisible();
    expect(reload).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(LOCALE_KEY)).toBeNull();
  });
});

describe("sign-up", () => {
  async function register() {
    const bodies: unknown[] = [];
    render(
      <ApiClientContext.Provider value={fakeClient(null, bodies)}>
        <SignUpForm onSuccess={() => {}} />
      </ApiClientContext.Provider>,
    );
    fireEvent.change(screen.getByTestId("signup-email"), { target: { value: USER.email } });
    fireEvent.change(screen.getByTestId("signup-username"), { target: { value: USER.username } });
    fireEvent.change(screen.getByTestId("signup-password"), { target: { value: "Sup3r$ecret!2026" } });
    fireEvent.click(screen.getByTestId("signup-submit"));
    await vi.waitFor(() => expect(bodies).toHaveLength(1));
    return bodies[0] as Record<string, unknown>;
  }

  it("sends no language when none was chosen on the device", async () => {
    expect(await register()).not.toHaveProperty("locale");
  });

  it("sends the language stored on the device", async () => {
    window.localStorage.setItem(LOCALE_KEY, "pt-BR");
    expect(await register()).toHaveProperty("locale", "pt-BR");
  });
});
