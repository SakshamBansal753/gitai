/* ==========================================================================
   GitAI — Single Source of Truth Data Module
   Synced directly with gitai/tool_catalog.py, gitai/orchestrator.py,
   gitai/cli.py, gitai/config.py, gitai/database.py, and gitai/repo_registry.py
   ========================================================================== */

window.GITAI_DATA = {
  version: "0.1.4",
  packageName: "gitai-assistant",
  pypiUrl: "https://pypi.org/project/gitai-assistant/",
  githubUrl: "https://github.com/SakshamBansal753/gitai",

  simulatorScenarios: [
    {
      label: "create repo",
      prompt: 'gitai "create repo payment at ./services"',
      decision: {
        tool: "create_repo",
        server: "github_server",
        arguments: {
          repo_name: "payment",
          private: false,
          description: "",
          local_path: "./services"
        }
      },
      output: "✓ Created @you/payment on GitHub, cloned into ./services/payment, and registered alias 'payment'.",
      latency: "Groq LPU · FastMCP stdio"
    },
    {
      label: "create file",
      prompt: 'gitai "create file README.md with content # Payment API in payment and push"',
      decision: {
        tool: "create_file",
        server: "git_server",
        arguments: {
          repo_name: "payment",
          file_name: "README.md",
          content: "# Payment API",
          commit_message: "Add README.md",
          push: true
        }
      },
      output: "✓ Wrote README.md in payment, committed 'Add README.md', and pushed to origin/main.",
      latency: "git_server · GitPython"
    },
    {
      label: "merge branch",
      prompt: 'gitai "merge feature into main in repo payment"',
      decision: {
        tool: "merge_branch",
        server: "git_server",
        arguments: {
          repo_name: "payment",
          source_branch: "feature",
          target_branch: "main"
        }
      },
      output: "✓ Merged branch 'feature' into 'main' and pushed updated ref to GitHub origin.",
      latency: "git_server · 6-stage path lookup"
    },
    {
      label: "show repos",
      prompt: 'gitai "show my repos"',
      decision: {
        tool: "list_my_repos",
        server: "github_server",
        arguments: {}
      },
      output: "Found repositories: payment (public) · gitai-assistant (public) · api-gateway (private).",
      latency: "github_server · PyGithub"
    },
    {
      label: "delete guard",
      prompt: 'gitai "delete repo sandbox"',
      decision: {
        tool: "delete_repo",
        server: "github_server",
        arguments: {
          repo_name: "sandbox",
          confirm: false
        }
      },
      output: "⚠ confirmation_required: Permanent deletion blocked. Re-run explicitly with confirm=true to proceed.",
      latency: "Safety Guardrail Active"
    }
  ],

  lifecycleSteps: [
    {
      num: "01",
      title: "CLI / Python SDK Invocation",
      file: "gitai/cli.py · gitai/__init__.py",
      tag: "Entrypoint",
      activeNodes: ["user", "cli"],
      desc: "Users invoke GitAI from the interactive REPL, one-shot terminal commands, or programmatically via gitai.Client().run() / await arun().",
      bullets: [
        "Instant flags handled without starting the async loop (--version, --help, --set-groq-key).",
        "Reads GROQ_API_KEY from environment/.env first, falling back to ~/.gitai/config.json.",
        "Returns structured dicts: { decision, result, response } for SDK callers."
      ]
    },
    {
      num: "02",
      title: "Clerk + Cloudflare Worker Auth",
      file: "gitai/auth.py · Edge Proxy",
      tag: "Zero-Secret OAuth2",
      activeNodes: ["cli", "auth"],
      desc: "Browser sign-in runs locally on port 8787 using Clerk's hosted SignIn flow. The session ID is exchanged through a serverless Cloudflare Worker proxy — zero Clerk secret keys ever ship in the package.",
      bullets: [
        "GET {CLERK_AUTH_PROXY_URL}/exchange?session_id=...",
        "Proxy returns scoped GitHub OAuth access token + Clerk user_id over HTTPS.",
        "Session credentials stay in process memory and pass to MCP workers via env."
      ]
    },
    {
      num: "03",
      title: "Encrypted Local-First Session DB",
      file: "gitai/database.py",
      tag: "AES-128 Fernet",
      activeNodes: ["auth", "db"],
      desc: "GitHub profile metadata and session state persist locally to ~/.gitai/gitai.db (SQLite via SQLAlchemy) — zero external DB setup or DNS failures. Power users can optionally override DATABASE_URL for PostgreSQL.",
      bullets: [
        "OAuth tokens encrypted at rest via AES-128-CBC + HMAC-SHA256 (cryptography.fernet).",
        "Key derived deterministically via SHA-256 from GITAI_SECRET_KEY.",
        "Automatic decryption happens strictly in-memory when executing GitHub tools."
      ]
    },
    {
      num: "04",
      title: "Query Condense & Hybrid Retrieval",
      file: "gitai/orchestrator.py · tool_catalog.py",
      tag: "Context Layer",
      activeNodes: ["cli", "orch"],
      desc: "Follow-up messages are rewritten into standalone queries using the last 6 history turns. Tool context loads from optional ChromaDB + Ollama (nomic-embed-text) semantic retrieval or instantly falls back to the in-memory 12-tool catalog.",
      bullets: [
        "Top-k retrieval controlled via RETRIEVAL_K (default: 3) when vector store is active.",
        "Zero-dependency fallback guarantees GitAI works immediately after pip install.",
        "Provides exact JSON parameter schemas and few-shot intent examples."
      ]
    },
    {
      num: "05",
      title: "Groq Router, Allowlist & Failover",
      file: "gitai/orchestrator.py",
      tag: "Guardrails",
      activeNodes: ["orch", "groq"],
      desc: "LangChain (LCEL) prompts Groq LPU inference to emit a single strict JSON decision. GitAI normalizes params → arguments, strips null keys, and rejects any tool name outside valid_tools before execution.",
      bullets: [
        "5-model fallback chain recovers from 404, 400, model_not_found, or decommissioned errors.",
        "Graceful 429 rate-limit message without crashing the REPL session.",
        "Blocks hallucinated tool names and unknown MCP servers before dispatch."
      ]
    },
    {
      num: "06",
      title: "Isolated FastMCP Stdio Execution",
      file: "gitai/git_server.py · github_server.py",
      tag: "MCP Subprocess",
      activeNodes: ["orch", "mcp"],
      desc: "Validated calls dispatch over JSON-RPC stdio (PythonStdioTransport) to dedicated git_server or github_server subprocesses with inherited session credentials and a 6-stage local repo path cascade.",
      bullets: [
        "6 local Git tools via GitPython (create_file, add_files_to_branch, status, clone, branches, merge).",
        "6 remote GitHub tools via PyGithub (create_repo, list_my_repos, search, issues, delete_repo).",
        "delete_repo requires explicit confirm=true before calling GitHub deletion."
      ]
    },
    {
      num: "07",
      title: "Human-Readable Synthesis",
      file: "gitai/orchestrator.py · Rich",
      tag: "Formatting",
      activeNodes: ["mcp", "user"],
      desc: "Raw JSON tool output passes through format_prompt to strip internal numeric IDs, node_ids, and owner metadata, returning crisp markdown tables and concise natural-language confirmations in the terminal.",
      bullets: [
        "Repository lists render as compact tables (Name, Stars, URL).",
        "Never fabricates facts absent from the underlying tool JSON response.",
        "Falls back to indented JSON if LLM formatting fails."
      ]
    }
  ],

  tools: [
    {
      name: "create_repo",
      server: "github_server",
      description: "Create a new GitHub repository for the authenticated user, clone it locally, and register it for name-based lookup.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "private", type: "bool", required: false, default: "false" },
        { name: "description", type: "str", required: false, default: '""' },
        { name: "local_path", type: "str", required: false, default: "GITAI_WORKSPACE_DIR" }
      ],
      example: 'create repo payment at ./services',
      notes: "Clones with authenticated URL and saves the alias into ~/.gitai/repo_registry.json."
    },
    {
      name: "list_my_repos",
      server: "github_server",
      description: "List repositories owned by the authenticated GitHub user, optionally filtered by a substring query.",
      params: [
        { name: "query", type: "str", required: false, default: '""' }
      ],
      example: "show my repos",
      notes: "Returns repository full_name and private flag for the active authenticated user."
    },
    {
      name: "search_repo",
      server: "github_server",
      description: "Search public GitHub repositories by keyword and optional programming language filter.",
      params: [
        { name: "query", type: "str", required: true },
        { name: "language", type: "str", required: false, default: '""' }
      ],
      example: "search github for fastmcp written in python",
      notes: "Returns up to 10 matching public repos with full_name, URL, and star count."
    },
    {
      name: "search_user_repo",
      server: "github_server",
      description: "Search repositories belonging to a specific GitHub username with an optional keyword filter.",
      params: [
        { name: "username", type: "str", required: true },
        { name: "query", type: "str", required: false, default: '""' }
      ],
      example: "find torvalds projects about linux",
      notes: "Constructs GitHub search qualifier user:<username> and returns up to 10 matches."
    },
    {
      name: "create_issue",
      server: "github_server",
      description: "Open a new issue with title and optional body on a specified GitHub repository.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "title", type: "str", required: true },
        { name: "body", type: "str", required: false, default: '""' },
        { name: "owner", type: "str", required: false, default: "active user" }
      ],
      example: "create issue in payment titled Fix webhook timeout",
      notes: "Defaults owner to the signed-in GitHub login if omitted."
    },
    {
      name: "delete_repo",
      server: "github_server",
      description: "Permanently delete a repository on GitHub. Guarded by an explicit confirmation flag.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "confirm", type: "bool", required: true, default: "false" },
        { name: "owner", type: "str", required: false, default: "active user" }
      ],
      example: "delete repo old-sandbox with confirm true",
      guard: "Safety gate: requires confirm=true",
      notes: "Returns status: 'confirmation_required' without deleting if confirm is false."
    },
    {
      name: "clone_repository",
      server: "git_server",
      description: "Clone an existing GitHub repository into the local workspace (or custom path) and register its alias.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "owner", type: "str", required: false, default: "active user" },
        { name: "local_path", type: "str", required: false, default: "GITAI_WORKSPACE_DIR" }
      ],
      example: "clone repo payment into ./apps",
      notes: "Refuses to overwrite a non-empty directory at the target location."
    },
    {
      name: "create_file",
      server: "git_server",
      description: "Create or write a file with content inside a local repository, and optionally branch, commit, and push.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "file_name", type: "str", required: true },
        { name: "content", type: "str", required: false, default: '""' },
        { name: "branch", type: "str", required: false, default: "current" },
        { name: "commit_message", type: "str", required: false, default: '""' },
        { name: "push", type: "bool", required: false, default: "false" }
      ],
      example: "create file README.md with content Hello World in payment",
      notes: "Creates missing parent directories and branches automatically. Only commits when commit_message is provided."
    },
    {
      name: "add_files_to_branch",
      server: "git_server",
      description: "Stage files or folders onto a target branch, commit them, and optionally push to GitHub origin.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "branch", type: "str", required: true },
        { name: "files", type: "list[str]", required: true },
        { name: "commit_message", type: "str", required: true },
        { name: "content", type: "str", required: false, default: '""' },
        { name: "push", type: "bool", required: false, default: "false" }
      ],
      example: "add app.py to dev branch and commit Initial API",
      notes: "Creates any missing file with optional content and walks folders while skipping .git/."
    },
    {
      name: "get_repo_status",
      server: "git_server",
      description: "Inspect the current branch plus modified, staged, and untracked files in a local git repository.",
      params: [
        { name: "repo_name", type: "str", required: false, default: "cwd" },
        { name: "repo_path", type: "str", required: false, default: "cwd" }
      ],
      example: "is my working directory clean",
      notes: "Defaults to the current working directory if neither repo_name nor repo_path is given."
    },
    {
      name: "get_branches",
      server: "git_server",
      description: "List all branches and the default branch for a GitHub repository directly via the GitHub API.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "owner", type: "str", required: false, default: "active user" }
      ],
      example: "show all branches for repo payment",
      notes: "Works unauthenticated for public repos when owner is supplied explicitly."
    },
    {
      name: "merge_branch",
      server: "git_server",
      description: "Merge source_branch into target_branch locally and push the resulting branch ref to GitHub origin.",
      params: [
        { name: "repo_name", type: "str", required: true },
        { name: "source_branch", type: "str", required: true },
        { name: "target_branch", type: "str", required: true },
        { name: "owner", type: "str", required: false, default: "active user" }
      ],
      example: "merge feature into main in repo payment",
      notes: "Checks out origin/<target_branch> automatically if target_branch is missing locally."
    }
  ],

  failoverModels: [
    { id: "openai/gpt-oss-120b", rank: "Primary · 01", role: "Default high-capacity router" },
    { id: "openai/gpt-oss-20b", rank: "Fallback · 02", role: "Fast compact reasoning tier" },
    { id: "qwen/qwen3.8-27b", rank: "Fallback · 03", role: "Structured JSON specialist" },
    { id: "llama-3.1-8b-instant", rank: "Fallback · 04", role: "Ultra-low latency Groq LPU" },
    { id: "llama-3.3-70b-versatile", rank: "Fallback · 05", role: "Production general fallback" }
  ],

  codeTabs: {
    sync: {
      label: "Python SDK (Sync)",
      filename: "example_sync.py",
      code: `<span class="tok-kw">import</span> gitai

<span class="tok-com"># Reads GROQ_API_KEY from env, .env, or ~/.gitai/config.json</span>
client = gitai.<span class="tok-fn">Client</span>()

<span class="tok-com"># Execute natural language commands synchronously</span>
res = client.<span class="tok-fn">run</span>(<span class="tok-str">"create repo payment at ./services"</span>)
<span class="tok-fn">print</span>(res[<span class="tok-str">"response"</span>])

<span class="tok-com"># Inspect the validated tool decision & raw MCP output</span>
<span class="tok-fn">print</span>(res[<span class="tok-str">"decision"</span>][<span class="tok-str">"tool"</span>])   <span class="tok-com"># -> "create_repo"</span>
<span class="tok-fn">print</span>(res[<span class="tok-str">"result"</span>][<span class="tok-str">"status"</span>])   <span class="tok-com"># -> "success"</span>`
    },
    async: {
      label: "Python SDK (Async)",
      filename: "example_async.py",
      code: `<span class="tok-kw">import</span> asyncio
<span class="tok-kw">import</span> gitai

<span class="tok-kw">async def</span> <span class="tok-fn">main</span>():
    <span class="tok-com"># Optionally pass your key explicitly</span>
    client = gitai.<span class="tok-fn">Client</span>(groq_api_key=<span class="tok-str">"gsk_your_api_key_here"</span>)

    payload = <span class="tok-kw">await</span> client.<span class="tok-fn">arun</span>(
        <span class="tok-str">"create file README.md with content # Payment API in payment"</span>
    )
    <span class="tok-fn">print</span>(payload[<span class="tok-str">"response"</span>])

asyncio.<span class="tok-fn">run</span>(<span class="tok-fn">main</span>())`
    },
    oneshot: {
      label: "CLI One-Shot",
      filename: "terminal.sh",
      code: `<span class="tok-com"># Install from PyPI (free & open source)</span>
pip install gitai-assistant

<span class="tok-com"># Save your free Groq key once (console.groq.com/keys)</span>
gitai <span class="tok-flag">--set-groq-key</span> gsk_your_api_key_here

<span class="tok-com"># Execute single commands straight from your shell</span>
gitai <span class="tok-str">"create repo analytics at ./projects"</span>
gitai <span class="tok-str">"show my repos"</span>
gitai <span class="tok-str">"merge feature into main in analytics"</span>`
    },
    repl: {
      label: "Interactive REPL",
      filename: "session.sh",
      code: `<span class="tok-com"># Start a multi-turn conversational session</span>
gitai

<span class="tok-com"># Built-in session commands inside the REPL:</span>
you&gt; whoami             <span class="tok-com"># Inspect verified session profile</span>
you&gt; show my repos      <span class="tok-com"># Lists your GitHub repositories</span>
you&gt; check branches     <span class="tok-com"># Follow-up condensed via chat history</span>
you&gt; relogin            <span class="tok-com"># Switch GitHub account via Clerk OAuth</span>
you&gt; logout             <span class="tok-com"># Deactivate session in local SQLite</span>
you&gt; exit               <span class="tok-com"># Close session cleanly</span>`
    }
  },

  securityCompare: {
    gitai: [
      { icon: "✓", title: "Zero backend secret keys in source", desc: "Clerk OAuth2 exchange runs on a serverless Cloudflare Worker edge proxy; no sk_ keys or DB passwords ship in the wheel." },
      { icon: "✓", title: "Encrypted local-first SQLite", desc: "Session tokens in ~/.gitai/gitai.db are encrypted at rest with AES-128-CBC + HMAC-SHA256 (Fernet)." },
      { icon: "✓", title: "Process-isolated MCP stdio", desc: "Credentials live in memory and pass to child git_server/github_server workers only via scoped env injection." },
      { icon: "✓", title: "Destructive action guardrail", desc: "delete_repo refuses execution unless confirm=true is explicitly passed, returning confirmation_required." }
    ],
    typical: [
      { icon: "!", warn: true, title: "Hardcoded keys or shared remote DBs", desc: "Many hobby AI CLIs embed admin tokens or require connecting to a developer's remote database password." },
      { icon: "!", warn: true, title: "Plaintext token JSON on disk", desc: "OAuth access tokens sit unencrypted in dotfiles ready to be scraped by scripts or accidental commits." },
      { icon: "!", warn: true, title: "Unvalidated shell eval execution", desc: "Direct LLM-to-bash wrappers can hallucinate flags or run destructive commands without an allowlist." },
      { icon: "!", warn: true, title: "Single fragile model endpoint", desc: "If one LLM model ID is deprecated or 404s, the entire CLI breaks until manually patched." }
    ]
  },

  envVars: [
    { name: "GROQ_API_KEY", defaultVal: "None (required)", scope: "Core", desc: "Your free Groq API key (from console.groq.com/keys). Overrides ~/.gitai/config.json if set in env or .env." },
    { name: "GROQ_MODEL", defaultVal: "openai/gpt-oss-120b", scope: "Core", desc: "Primary Groq model ID before entering the 5-model automatic failover chain." },
    { name: "GITAI_WORKSPACE_DIR", defaultVal: "~/GitAI_Workspace", scope: "Core", desc: "Default directory where repositories are cloned or initialized when local_path is omitted." },
    { name: "DATABASE_URL", defaultVal: "sqlite:///~/.gitai/gitai.db", scope: "Storage", desc: "SQLAlchemy connection string. Defaults to zero-config local SQLite; accepts PostgreSQL URLs with [postgres] extra." },
    { name: "GITAI_SECRET_KEY", defaultVal: "built-in local default", scope: "Security", desc: "Passphrase hashed with SHA-256 to derive the AES-128 Fernet key for encrypting stored GitHub tokens." },
    { name: "CLERK_PUBLISHABLE_KEY", defaultVal: "GitAI hosted app key", scope: "Auth", desc: "Clerk Publishable Key used to render the browser GitHub sign-in page (safe client key)." },
    { name: "CLERK_AUTH_PROXY_URL", defaultVal: "GitAI Cloudflare Worker", scope: "Auth", desc: "URL of the serverless /exchange proxy that exchanges session_id for a GitHub OAuth token." },
    { name: "CLERK_SIGNIN_URL", defaultVal: "Clerk hosted URL", scope: "Auth", desc: "Fallback Clerk sign-in page URL override for self-hosted deployments." },
    { name: "AUTH_CALLBACK_PORT", defaultVal: "8787", scope: "Auth", desc: "Localhost port used during the browser OAuth callback handshake." },
    { name: "OLLAMA_HOST", defaultVal: "http://localhost:11434", scope: "RAG (Optional)", desc: "Ollama server URL for local dense embeddings when using ChromaDB tool retrieval." },
    { name: "EMBED_MODEL", defaultVal: "nomic-embed-text", scope: "RAG (Optional)", desc: "Embedding model used to vectorize tool descriptions and example phrases." },
    { name: "ROUTER_MODEL", defaultVal: "llama3.2", scope: "RAG (Optional)", desc: "Optional local router model configuration constant." },
    { name: "CHROMA_DIR", defaultVal: "gitai/chroma_db", scope: "RAG (Optional)", desc: "Directory containing the optional persistent ChromaDB vector index." },
    { name: "CHROMA_COLLECTION", defaultVal: "gitai_tools", scope: "RAG (Optional)", desc: "ChromaDB collection name queried by the orchestrator retriever." },
    { name: "RETRIEVAL_K", defaultVal: "3", scope: "RAG (Optional)", desc: "Number of top semantically similar tools retrieved per query when ChromaDB is active." }
  ],

  cliFlags: [
    { flag: "gitai", desc: "Launch the interactive multi-turn REPL shell (signs in via GitHub if needed)." },
    { flag: 'gitai "<command>"', desc: "Run a single natural-language command in one-shot mode and exit cleanly." },
    { flag: "gitai --set-groq-key <KEY>", desc: "Save your Groq API key to ~/.gitai/config.json." },
    { flag: "gitai --whoami  (or --profile)", desc: "Print the verified GitHub profile table from the local database." },
    { flag: "gitai --relogin  (or --login)", desc: "Force a fresh browser sign-in flow to switch GitHub accounts." },
    { flag: "gitai --version  (or -v)", desc: "Print the installed GitAI version (0.1.4)." },
    { flag: "gitai --help  (or -h)", desc: "Show the CLI usage summary and sample commands." }
  ],

  faqs: [
    {
      q: "Why did I get '401 Invalid API Key' even after running --set-groq-key?",
      a: "GitAI checks environment variables and any local .env file in your current directory BEFORE reading ~/.gitai/config.json. Remove any stale GROQ_API_KEY entry from your .env file (or shell environment) so your newly saved key in ~/.gitai/config.json takes effect."
    },
    {
      q: "Do I need to install Ollama or ChromaDB?",
      a: "No. Both are completely optional extras (pip install \"gitai-assistant[rag]\"). Out of the box, GitAI uses its built-in zero-dependency 12-tool catalog so it works immediately with only a free Groq API key."
    },
    {
      q: "How much does it cost to run GitAI?",
      a: "GitAI itself is free and MIT-licensed on PyPI. It uses a Bring-Your-Own-Key (BYOK) model with Groq's free API tier (console.groq.com/keys) and a free Clerk/Cloudflare Worker auth proxy."
    },
    {
      q: "Why did 'gitai.cli' not work in PowerShell?",
      a: "The installed terminal command is gitai (not gitai.cli). Run gitai --relogin directly, or use python -m gitai.cli --relogin if your Python Scripts folder is not in your system PATH."
    },
    {
      q: "Where are my GitHub tokens and repository aliases stored?",
      a: "Your GitHub OAuth session record is saved locally inside ~/.gitai/gitai.db (SQLite) with the token encrypted via AES-128-CBC + HMAC-SHA256 (Fernet). Local repository path aliases live in ~/.gitai/repo_registry.json, and your Groq key is saved in ~/.gitai/config.json."
    },
    {
      q: "What if port 8787 is already in use during sign-in?",
      a: "Set AUTH_CALLBACK_PORT to another free port (e.g. AUTH_CALLBACK_PORT=8899) in your environment or .env file and re-run gitai --relogin."
    }
  ]
};
