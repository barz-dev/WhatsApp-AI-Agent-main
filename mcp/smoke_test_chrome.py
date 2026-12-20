#!/usr/bin/env python3
"""Smoke test for chrome_devtools MCP server over stdio."""

import asyncio
import json
import os
import sys
from pathlib import Path

SERVER_SCRIPT = str(Path(__file__).with_name("chrome_devtools_server.js"))

async def run_smoke_test():
    proc = await asyncio.create_subprocess_exec(
        "node",
        SERVER_SCRIPT,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )

    async def read_msg():
        while True:
            line = await proc.stdout.readline()
            if not line:
                raise RuntimeError("Process closed stdout prematurely")
            text = line.decode().strip()
            if not text:
                continue
            try:
                return json.loads(text)
            except json.JSONDecodeError:
                continue

    async def send_msg(obj):
        data = (json.dumps(obj) + "\n").encode()
        proc.stdin.write(data)
        await proc.stdin.drain()

    try:
        # 1. Initialize
        await send_msg({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "smoke-tester", "version": "1.0"}
            }
        })
        init_res = await read_msg()
        print("[1] Initialize response:", init_res.get("result", {}).get("serverInfo"))

        # 2. Initialized notification
        await send_msg({"jsonrpc": "2.0", "method": "notifications/initialized"})

        # 3. List tools
        await send_msg({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/list",
            "params": {}
        })
        tools_res = await read_msg()
        tools = tools_res.get("result", {}).get("tools", [])
        print(f"[2] Tools list received: {len(tools)} tools available")

        # 4. Call list_pages
        await send_msg({
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "list_pages",
                "arguments": {}
            }
        })
        call_res = await read_msg()
        print("[3] Tool call list_pages result:", call_res)

        print("\nAll smoke test checks passed!")
    finally:
        try:
            proc.terminate()
            await proc.wait()
        except Exception:
            pass

if __name__ == "__main__":
    asyncio.run(run_smoke_test())
