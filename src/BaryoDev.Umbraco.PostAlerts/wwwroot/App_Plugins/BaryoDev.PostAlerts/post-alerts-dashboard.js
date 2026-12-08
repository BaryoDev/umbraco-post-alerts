// Plain custom element with no build step, same approach as the Comments dashboard.
const API = "/umbraco/management/api/v1/post-alerts";
const BASE = "/App_Plugins/BaryoDev.PostAlerts";
const V = new URL(import.meta.url).search;
const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 134 32" role="img" aria-label="baryo.dev"><rect x="0" y="0" width="32" height="32" rx="8" fill="#0b7a55"/><path d="M9 8v16h7a5 5 0 0 0 0-10h-3" fill="none" stroke="#fbf7ee" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="9" r="2.4" fill="#ffcd3c"/><text x="40" y="22" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-size="18" font-weight="700" fill="currentColor">baryo.dev</text></svg>`;

const Base = await import("@umbraco-cms/backoffice/element-api")
  .then(({ UmbElementMixin }) => UmbElementMixin(HTMLElement))
  .catch(() => HTMLElement);

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const tokens = new WeakMap();

async function token(host) {
  if (!tokens.has(host)) {
    tokens.set(host, Promise.all([
      import("@umbraco-cms/backoffice/context-api"),
      import("@umbraco-cms/backoffice/auth"),
    ]).then(([{ UmbContextConsumer }, { UMB_AUTH_CONTEXT }]) => {
      const consumer = new UmbContextConsumer(host, UMB_AUTH_CONTEXT);
      const auth = consumer.asPromise();
      consumer.request();
      return auth;
    }).catch(() => null));
  }
  const auth = await tokens.get(host);
  return auth ? auth.getLatestToken() : null;
}

async function call(host, path, method = "GET") {
  const t = await token(host);
  const response = await fetch(API + path, {
    method,
    credentials: "same-origin",
    headers: t ? { Authorization: `Bearer ${t}` } : {},
  });
  let body = null;
  try { body = response.status === 204 ? null : await response.json(); } catch { body = null; }
  if (response.status === 401 || response.status === 403) throw new Error("You do not have access to this.");
  if (!response.ok) throw new Error(body?.error || `Request failed (${response.status}).`);
  return body;
}

class PostAlertsDashboard extends Base {
  #data = null;
  #error = "";
  #notice = "";
  #busy = false;

  connectedCallback() {
    super.connectedCallback?.();
    this.#load();
  }

  async #load() {
    this.#busy = true;
    this.#render();
    try {
      this.#data = await call(this, "/summary");
      this.#error = "";
    } catch (e) {
      this.#error = e.message;
    }
    this.#busy = false;
    this.#render();
  }

  async #test() {
    this.#busy = true;
    this.#notice = "";
    this.#error = "";
    this.#render();
    try {
      const r = await call(this, "/test-digest", "POST");
      this.#notice = `Test digest with ${r.posts} post${r.posts === 1 ? "" : "s"} sent to ${r.sentTo}.`;
    } catch (e) {
      this.#error = e.message;
    }
    this.#busy = false;
    this.#render();
  }

  #render() {
    const d = this.#data;
    const when = (v) => (v ? new Date(v).toLocaleString() : "Not yet");
    const stat = (label, value, sub = "") => `
      <uui-box headline="${esc(label)}">
        <div class="bdpa-num">${esc(value)}</div>
        ${sub ? `<p class="bdpa-note">${esc(sub)}</p>` : ""}
      </uui-box>`;
    const problems = (title, list) => list?.length
      ? `<div class="bdpa-msg bdpa-msg--warning"><p>${esc(title)}</p><ul>${list.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`
      : "";
    this.innerHTML = `
      <link rel="stylesheet" href="${BASE}/dashboard.css${V}" />
      <div class="bdpa">
        <div class="bdpa-head">${LOGO}<h1 class="bdpa-title">Post alerts</h1></div>
        ${this.#error ? `<div class="bdpa-msg bdpa-msg--danger" role="alert">${esc(this.#error)}</div>` : ""}
        ${this.#notice ? `<div class="bdpa-msg bdpa-msg--positive" role="status">${esc(this.#notice)}</div>` : ""}
        ${d ? `
          <div class="bdpa-cards">
            ${stat("Email subscribers", d.confirmedSubscribers, `${d.pendingSubscribers} waiting to confirm`)}
            ${stat("Browser push", d.pushSubscriptions, d.pushReady ? "Push is on" : "Push is off")}
            ${stat("Last digest", d.lastDigest ? when(d.lastDigest.completedUtc ?? d.lastDigest.periodEndUtc) : "Not yet",
              d.lastDigest ? `${d.lastDigest.status}, ${d.lastDigest.sent} of ${d.lastDigest.recipients} sent, ${d.lastDigest.posts} posts` : "")}
            ${stat("Next digest due", d.nextDigestUtc ? when(d.nextDigestUtc) : "Off", d.emailReady ? `Time zone ${d.timeZone}` : "Email is off")}
          </div>
          ${d.emailReady ? "" : problems("Email digest is off:", d.emailProblems)}
          ${d.pushReady ? "" : problems("Browser push is off:", d.pushProblems)}
        ` : (this.#busy ? `<p class="bdpa-note"><uui-loader></uui-loader> Loading.</p>` : "")}
        <div class="bdpa-actions">
          <uui-button look="primary" color="positive" label="Send test digest to me" data-test ${this.#busy || !d?.emailReady ? "disabled" : ""}>Send test digest to me</uui-button>
          <uui-button look="secondary" label="Refresh" data-refresh ${this.#busy ? "disabled" : ""}>Refresh</uui-button>
        </div>
        <p class="bdpa-note">The test email goes to your own backoffice address. It does not count as a digest run.</p>
      </div>`;
    this.querySelector("[data-test]")?.addEventListener("click", () => this.#test());
    this.querySelector("[data-refresh]")?.addEventListener("click", () => this.#load());
  }
}

customElements.define("baryodev-post-alerts-dashboard", PostAlertsDashboard);
export default PostAlertsDashboard;
export { PostAlertsDashboard as element };
