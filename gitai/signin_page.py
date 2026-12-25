# gitai/signin_page.py
"""
Builds the local sign-in HTML page using Clerk's official <SignIn /> prebuilt
component, loaded via the CDN <script> tag method.
Hardened against reflected/DOM XSS, clickjacking, and cross-origin CSRF.
"""

import html

try:
    from .security import validate_clerk_publishable_key, validate_hostname
except (ImportError, ValueError):
    from security import validate_clerk_publishable_key, validate_hostname

SIGNIN_HTML_TEMPLATE = """<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="referrer" content="no-referrer" />
  <title>GitAI Sign In</title>
  <style>
    body {{
      font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 100vh;
      margin: 0;
      background: #181614;
      color: #f4f0e8;
    }}
    #app {{
      text-align: center;
      max-width: 440px;
      width: 100%;
      padding: 32px;
      background: #23201d;
      border: 1px solid #3a342e;
      border-radius: 12px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    }}
    h2 {{
      margin-top: 0;
      margin-bottom: 8px;
      color: #f4f0e8;
    }}
    p.subtitle {{
      color: #aba195;
      font-size: 14px;
      margin-top: 0;
      margin-bottom: 24px;
    }}
    .user-card {{
      background: #2c2824;
      border: 1px solid #3a342e;
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 20px;
      display: flex;
      align-items: center;
      gap: 12px;
      text-align: left;
    }}
    .avatar {{
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: #3a342e;
      object-fit: cover;
    }}
    .user-info {{
      flex: 1;
      overflow: hidden;
    }}
    .user-name {{
      font-weight: 600;
      color: #fcfbf8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }}
    .user-email {{
      font-size: 12px;
      color: #aba195;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }}
    .btn {{
      display: block;
      width: 100%;
      padding: 10px 16px;
      border-radius: 6px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      border: none;
      box-sizing: border-box;
      margin-top: 10px;
      transition: background 0.15s;
    }}
    .btn-primary {{
      background: #d94126;
      color: #fcfbf8;
    }}
    .btn-primary:hover {{
      background: #b63119;
    }}
    .btn-secondary {{
      background: #2c2824;
      color: #f4f0e8;
      border: 1px solid #4a423b;
    }}
    .btn-secondary:hover {{
      background: #3a342e;
    }}
    #status {{
      margin-top: 16px;
      font-size: 13px;
      color: #e0a955;
    }}
    .complete-title {{
      color: #fcfbf8;
      margin-bottom: 8px;
    }}
    .complete-sub {{
      color: #aba195;
      font-size: 14px;
    }}
    .complete-note {{
      color: #e0a955;
      font-size: 13px;
    }}
  </style>
</head>
<body data-csrf-nonce="{csrf_nonce}">
  <div id="app">
    <h2>GitAI Sign In</h2>
    <p class="subtitle">Authenticate with your GitHub account for this CLI session.</p>

    <div id="user-prompt" style="display: none;">
      <div class="user-card">
        <img id="avatar-img" class="avatar" src="" alt="avatar" referrerpolicy="no-referrer" />
        <div class="user-info">
          <div id="user-display-name" class="user-name"></div>
          <div id="user-display-email" class="user-email"></div>
        </div>
      </div>
      <button type="button" id="btn-confirm" class="btn btn-primary">Continue as this user</button>
      <button type="button" id="btn-switch" class="btn btn-secondary">Sign in with different account</button>
    </div>

    <div id="sign-in"></div>
    <div id="status"></div>
  </div>

  <script
    defer
    crossorigin="anonymous"
    src="https://{frontend_api}/npm/@clerk/ui@1/dist/ui.browser.js"
    type="text/javascript"
  ></script>

  <script
    defer
    crossorigin="anonymous"
    data-clerk-publishable-key="{publishable_key}"
    src="https://{frontend_api}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"
    type="text/javascript"
  ></script>

  <script>
    (function () {{
      "use strict";
      const csrfNonce = document.body.getAttribute('data-csrf-nonce') || '';

      function safeImageUrl(url) {{
        if (!url || typeof url !== 'string') return '';
        try {{
          const parsed = new URL(url, window.location.origin);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {{
            return parsed.href;
          }}
        }} catch (_) {{}}
        return '';
      }}

      function setStatus(text) {{
        const statusEl = document.getElementById('status');
        statusEl.textContent = text;
      }}

      function showCompletion(username) {{
        const app = document.getElementById('app');
        app.textContent = '';

        const h2 = document.createElement('h2');
        h2.className = 'complete-title';
        h2.textContent = 'GitAI Login Complete';

        const p1 = document.createElement('p');
        p1.className = 'complete-sub';
        p1.appendChild(document.createTextNode('Signed in as '));
        const b = document.createElement('b');
        b.textContent = username;
        p1.appendChild(b);
        p1.appendChild(document.createTextNode('.'));

        const p2 = document.createElement('p');
        p2.className = 'complete-note';
        p2.textContent = 'Details verified safely. You can return to your terminal.';

        app.appendChild(h2);
        app.appendChild(p1);
        app.appendChild(p2);
      }}

      function showUserConfirmation() {{
        const user = Clerk.user;
        const name = user.fullName || user.username || 'User';
        const email = user.primaryEmailAddress ? user.primaryEmailAddress.emailAddress : '';
        const avatar = safeImageUrl(user.imageUrl);

        document.getElementById('user-display-name').textContent = name;
        document.getElementById('user-display-email').textContent = email;
        const img = document.getElementById('avatar-img');
        if (avatar) {{
          img.src = avatar;
          img.style.display = 'block';
        }} else {{
          img.removeAttribute('src');
          img.style.display = 'none';
        }}

        document.getElementById('user-prompt').style.display = 'block';
        document.getElementById('sign-in').style.display = 'none';
      }}

      function renderSignInForm() {{
        document.getElementById('user-prompt').style.display = 'none';
        const signInDiv = document.getElementById('sign-in');
        signInDiv.style.display = 'block';
        Clerk.mountSignIn(signInDiv);

        const interval = setInterval(async () => {{
          if (Clerk.isSignedIn) {{
            clearInterval(interval);
            await notifyServer();
          }}
        }}, 1000);
      }}

      async function switchAccount() {{
        setStatus('Signing out previous account...');
        await Clerk.signOut();
        setStatus('');
        renderSignInForm();
      }}

      async function notifyServer() {{
        document.getElementById('user-prompt').style.display = 'none';
        document.getElementById('sign-in').style.display = 'none';
        setStatus('Completing secure authentication...');

        const sessionId = Clerk.session.id;
        const params = new URLSearchParams({{
          session_id: sessionId,
          state: csrfNonce,
        }});
        const res = await fetch('/capture?' + params.toString(), {{
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        }});

        if (!res.ok) {{
          setStatus('Login verification failed. Please retry from your terminal.');
          return;
        }}

        const user = Clerk.user;
        const username = user.username || user.firstName || 'user';
        showCompletion(username);
      }}

      document.getElementById('btn-confirm').addEventListener('click', notifyServer);
      document.getElementById('btn-switch').addEventListener('click', switchAccount);

      window.addEventListener('load', async function () {{
        await Clerk.load({{
          ui: {{ ClerkUI: window.__internal_ClerkUICtor }},
        }});

        if (Clerk.isSignedIn) {{
          showUserConfirmation();
        }} else {{
          renderSignInForm();
        }}
      }});
    }})();
  </script>
</body>
</html>
"""


def build_signin_html(publishable_key: str, frontend_api: str, csrf_nonce: str = "") -> str:
    safe_pk = html.escape(validate_clerk_publishable_key(publishable_key), quote=True)
    safe_domain = html.escape(validate_hostname(frontend_api), quote=True)
    safe_nonce = html.escape(str(csrf_nonce or ""), quote=True)
    return SIGNIN_HTML_TEMPLATE.format(
        publishable_key=safe_pk,
        frontend_api=safe_domain,
        csrf_nonce=safe_nonce,
    )
