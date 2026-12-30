// Appels à l'API de collecte.

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function errorOf(response) {
  try {
    return (await response.json()).error;
  } catch {
    // Réponse du proxy, sans JSON.
    return `Error ${response.status}.`;
  }
}

export async function call(path, { method = "GET", json, body, headers = {}, signal } = {}) {
  const init = { method, headers: { ...headers }, signal, credentials: "same-origin" };
  if (json !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(json);
  } else if (body !== undefined) {
    init.body = body;
  }
  let response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(0, "No network, or the server can't be reached. Nothing is lost, try again.");
  }
  if (!response.ok) {
    if (response.status === 401 && path !== "/api/session") {
      document.dispatchEvent(new Event("session-lost"));
      throw new ApiError(401, "Session expired: please sign in again.");
    }
    throw new ApiError(response.status, await errorOf(response));
  }
  return response.status === 204 ? null : response.json();
}
