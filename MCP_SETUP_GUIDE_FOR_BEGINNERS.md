# AGX CRM MCP Server Setup Guide

This guide explains how to connect **Claude Desktop**, **Cursor**, **Antigravity**, or **ChatGPT** to your AGX CRM MySQL database via the Model Context Protocol (MCP) Server or Cloud HTTP/Serverless OpenAPI endpoints.

## Prerequisites
- **Node.js 18+** installed
- **Hostinger MySQL Credentials** (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`) configured in `.env`
- **Strong `API_AUTH_TOKEN`** configured in `.env` and Netlify environment variables (minimum 32 random characters; fail-closed authentication is always enforced)

---

## Step 1: Build the MCP Server

```powershell
npm run mcp:build
```

Compiled entrypoint: `mcp-server/dist/index.js` (Stdio) and `mcp-server/dist/http-server.js` (HTTP bridge on port `3333`).

---

## Step 2: Connect Desktop AI Clients (Stdio Transport)

### Claude Desktop
Edit your Claude Desktop config file:
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "agx-crm": {
      "command": "node",
      "args": [
        "c:/Users/Abhinav/Documents/Antigravity Files/agx_website/mcp-server/dist/index.js"
      ],
      "env": {
        "DB_HOST": "<YOUR_MYSQL_HOST>",
        "DB_PORT": "3306",
        "DB_NAME": "<YOUR_MYSQL_DATABASE>",
        "DB_USER": "<YOUR_MYSQL_USER>",
        "DB_PASSWORD": "<YOUR_MYSQL_PASSWORD>"
      }
    }
  }
}
```

Fully quit and reopen Claude Desktop after saving. Look for the **29 AGX CRM tools** under the tools menu.

---

## Step 3: HTTP Bridge & ChatGPT Custom Actions (Port 3333 / Netlify Cloud)

Start the local HTTP bridge (defaults to port `3333`):

```powershell
npm --prefix mcp-server run start:http
```

Verify health cleanly:

```powershell
curl http://localhost:3333/api/mcp/health
```

### ChatGPT Custom GPT Actions
1. Create a GPT and click **Create new action**.
2. Import schema from:
   - Production Cloud: `https://agxperience.netlify.app/openapi.json`
   - Or local HTTP bridge: `http://localhost:3333/openapi.json`
3. Under **Authentication**:
   - Select **API Key**
   - Auth Type: **Bearer**
   - API Key: Paste the exact `API_AUTH_TOKEN` set in your server `.env` / Netlify dashboard (never leave Authentication set to `None` or commit tokens to documentation).

### Example Authenticated Request

```bash
curl -X POST http://localhost:3333/api/tools/get_daily_briefing \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_CONFIGURED_API_AUTH_TOKEN" \
  -d "{}"
```

---

## Canonical 29 Unified Tools
All OpenAPI specs (`public/openapi.json`, `mcp-server/openapi.json`) and both MCP transports (Stdio & HTTP `:3333`) expose the exact same 29 canonical tools:
- **Executive & Finance**: `get_daily_briefing`, `get_financial_summary`, `list_invoices`, `create_invoice`, `record_payment`, `create_quotation`, `record_expense`
- **Leads & Onboarding**: `search_leads`, `create_lead`, `update_lead`, `log_lead_activity`, `convert_lead_to_client`
- **Clients & Projects**: `search_clients`, `create_client`, `update_client`, `list_projects`, `create_project`, `update_project`, `update_milestone`
- **Tasks & Issues**: `get_tasks`, `create_task`, `update_task`, `list_issues`, `resolve_issue`
- **Partners & Calendar**: `calculate_partner_commissions`, `create_partner_referral`, `record_partner_payout`, `get_upcoming_events`, `schedule_event`
