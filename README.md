# GitAI: Agentic Natural Language Engine for Git & GitHub

[![PyPI version](https://img.shields.io/pypi/v/gitai-assistant.svg)](https://pypi.org/project/gitai-assistant/)
[![Python 3.10+](https://img.shields.io/pypi/pyversions/gitai-assistant.svg)](https://pypi.org/project/gitai-assistant/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

GitAI translates natural language commands into Git and GitHub operations. Built on the **Model Context Protocol (`FastMCP`)** and accelerated by **Groq LPU inference**, GitAI provides an interactive CLI and an embeddable Python SDK with zero database configuration required by end users.

> 📦 **Available on PyPI:** [`pip install gitai-assistant`](https://pypi.org/project/gitai-assistant/)


---

## Architecture Overview

```mermaid
flowchart TD
    User([Developer / Terminal / Python SDK]) --> CLI[GitAI CLI / Client SDK]
    
    subgraph AuthLayer ["Authentication & Encrypted Storage"]
        CLI --> Clerk[Clerk Browser Sign-In]
        Clerk --> Worker[Cloudflare Worker Auth Proxy]
        Worker --> OAuth[GitHub OAuth Access Token]
        OAuth --> InMem[In-Memory Process Session]
        OAuth --> LocalDB[(SQLite ~/.gitai/gitai.db - AES Fernet)]
    end

    subgraph CoreEngine ["GitAI Core Orchestrator"]
        CLI --> Orch[Orchestrator Engine]
        InMem -. Environment Variables .-> FastMCP_Subprocesses
        Orch --> Groq[Groq LPU Inference Router]
        Groq --> Catalog[Tool Catalog & Optional ChromaDB RAG]
    end

    subgraph FastMCP_Subprocesses ["FastMCP Stdio Transport Subprocesses"]
        Orch --> GitServer[git_server.py]
        Orch --> GHServer[github_server.py]
    end

    subgraph ExecutionLayer ["Execution Layer"]
        GitServer --> LocalGit[Local Git Engine - GitPython]
        LocalGit --> Workspace[(Local Git Workspace)]
        GHServer --> PyGithub[PyGithub REST API Client]
        PyGithub --> RemoteGH[GitHub Cloud API]
    end
```

---

## Core Subsystems

### 1. Natural Language Routing Engine
GitAI routes user queries to the appropriate tools out-of-the-box without requiring local vector database infrastructure:
* **Tool Catalog & Optional RAG**: A registry of 12 Git and GitHub actions defined with JSON schemas in `tool_catalog.py`, with optional semantic retrieval via **ChromaDB** + **Ollama** (`nomic-embed-text`).
* **LLM Reasoning & Multi-Model Failover**: Queries are interpreted by Groq models (`openai/gpt-oss-120b` with automatic failover across `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `llama-3.1-8b-instant`, and `llama-3.3-70b-versatile`).
* **Semantic Dispatch**: The orchestrator validates structured JSON tool decisions against the retrieved tool allowlist (`valid_tools`), normalizes arguments, and executes the tool via MCP clients.

### 2. FastMCP Tool Execution Subprocesses
Operations are isolated into dedicated FastMCP servers:
* **`git_server.py`**: Manages local repository state, staging, commits, branch management, merges, and filesystem interactions.
* **`github_server.py`**: Interacts with the GitHub REST API for creating repositories, managing issues, listing remotes, and repository cleanup.
* **Stdio Process Isolation**: Subprocesses run through `PythonStdioTransport`, receiving in-memory process credentials via environment mapping while operating independently of the main thread.

### 3. Zero-Secret OAuth2 Authentication Pipeline
* **OAuth Handshake**: Authentication is initiated locally on port `8787` using Clerk's hosted browser sign-in flow.
* **Serverless Auth Proxy**: Session exchange is delegated to an edge **Cloudflare Worker**, ensuring zero Clerk secret keys exist in client code.
* **Secure Token Delegation**: Upon completion, GitHub OAuth tokens are captured directly into process memory and passed to child MCP servers via environment injection.

### 4. Encrypted Local-First Storage
User sessions and active GitHub profiles default to local **SQLite** (`~/.gitai/gitai.db`) via SQLAlchemy—requiring zero database setup or external network credentials:
* **Encryption at Rest**: Stored GitHub OAuth tokens are encrypted using **AES-128-CBC + HMAC-SHA256** (`cryptography.fernet`) before persisting to the database.
* **Optional PostgreSQL Support**: Power users can supply a custom `DATABASE_URL` (e.g., PostgreSQL) via `.env` or environment variables.

---

## Request Lifecycle

1. **User Invocation**: The user enters a natural language query (e.g. `create repo backend at ./services`).
2. **Session Verification**: The session state is checked in process memory and verified against the local encrypted database.
3. **Intent Normalization**: The orchestrator condenses conversational follow-ups into a standalone intent string.
4. **Tool Resolution**: Available tools are presented to the Groq model, which selects the target tool and structured parameters.
5. **MCP Dispatch**: The orchestrator validates the tool name and sends the JSON-RPC call over standard input/output to the appropriate FastMCP server (`git_server` or `github_server`).
6. **Execution**: The server executes the action via GitPython or PyGithub and returns a structured response.
7. **Synthesis**: The output is formatted and displayed to the user via Rich markdown tables and logs.

---

## Installation

### From PyPI
```bash
pip install gitai-assistant
```

*(Optional extras for PostgreSQL storage or local ChromaDB/Ollama vector search:)*
```bash
pip install "gitai-assistant[postgres,rag]"
```

### From GitHub Repository
```bash
pip install git+https://github.com/SakshamBansal753/gitai.git
```

### From Local Source
```bash
git clone https://github.com/SakshamBansal753/gitai.git
cd gitai
cp .env.example .env   # Add your GROQ_API_KEY (or use gitai --set-groq-key)
pip install -e .
```

---

## Configuration

GitAI requires only a free Groq API key. Database and OAuth infrastructure are pre-configured.

### Setting your Groq API Key

Option A: Via CLI
```bash
gitai --set-groq-key gsk_your_api_key_here
```

Option B: Via Environment Variable
```bash
export GROQ_API_KEY="gsk_your_api_key_here"      # Linux / macOS
$env:GROQ_API_KEY="gsk_your_api_key_here"       # Windows PowerShell
```

---

## CLI Usage

### Interactive Shell
Launch the interactive session:
```bash
gitai
```
*(Alternative syntax if Scripts directory is not in system PATH: `python -m gitai`)*

### One-Shot Execution
Execute individual instructions directly:
```bash
gitai "create repo payment at ./gitflow"
gitai "create file README.md with content # Payment Service"
gitai "show my repos"
```

### Management Commands
```bash
gitai --whoami       # Inspect active authenticated database session
gitai --relogin      # Switch GitHub accounts
gitai --version      # Print installed version
gitai --help         # Show available flags
```

---

## Python SDK Reference

GitAI can be embedded directly into custom Python applications and automated scripts:

```python
import gitai

# Initializes using GROQ_API_KEY from environment or ~/.gitai/config.json
client = gitai.Client()

# Execute operations synchronously
result = client.run("create repo service-auth at ./microservices")
print(result["response"])

# Stage, commit, and push
res_commit = client.run("add all files and commit with message 'Initial release'")
print(res_commit["response"])

# Query repositories
res_repos = client.run("show my repos")
print(res_repos["response"])
```

### Asynchronous Execution
```python
import asyncio
import gitai

async def main():
    client = gitai.Client()
    result = await client.arun("get status of repo payment")
    print(result["response"])

asyncio.run(main())
```

---

## Tool Capabilities Matrix

| Tool | MCP Server | Description | Example Query |
| :--- | :--- | :--- | :--- |
| `create_repo` | `github_server` | Creates remote GitHub repository and clones locally | `"create repo analytics at ./projects"` |
| `list_my_repos` | `github_server` | Lists repositories for the signed-in user | `"show my repos"` |
| `search_repo` | `github_server` | Searches public repositories on GitHub | `"search github for fastmcp"` |
| `create_issue` | `github_server` | Opens an issue in a designated repository | `"create issue in payment titled Bug with login"` |
| `delete_repo` | `github_server` | Deletes a remote GitHub repository | `"delete repo test-repo with confirm true"` |
| `clone_repository`| `git_server` | Clones a repository by name or URL | `"clone repo payment to ./apps"` |
| `create_file` | `git_server` | Writes or updates files in a local repository | `"create file index.js with content console.log('hello')"` |
| `add_files_to_branch` | `git_server` | Stages modified files and creates commits | `"add files to branch main with commit 'Update docs'"` |
| `get_repo_status` | `git_server` | Reports git branch, modified, and untracked files | `"git status"` / `"is working tree clean"` |
| `get_branches` | `git_server` | Lists local and remote git branches | `"show all branches for repo payment"` |
| `merge_branch` | `git_server` | Merges one branch into another | `"merge feature into main"` |
| `search_user_repo`| `github_server` | Searches inside user repositories | `"find repositories matching docs"` |

---

## Security Model

1. **Zero Secret Keys in Source**: Clerk OAuth token exchange is handled via a serverless Cloudflare Worker proxy; no backend secret keys or database passwords exist in client code.
2. **Ephemeral Process Environment**: Credentials live in process memory during active CLI sessions and are shared with child MCP workers via isolated stdio transport.
3. **Encrypted Storage at Rest**: OAuth tokens stored in `~/.gitai/gitai.db` are encrypted using AES-128-CBC + HMAC-SHA256 (`cryptography.fernet`).
4. **Encrypted Transport**: All communication with Groq, Clerk, the auth proxy, and GitHub APIs occurs exclusively over HTTPS.

---

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
