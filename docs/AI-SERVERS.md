# Setting up an AI server for Lounge Tidy

Lounge Tidy works with **Ollama** or any server with an **OpenAI-compatible API** that you run yourself:
LM Studio, llama.cpp (`llama-server`), KoboldCpp, vLLM, text-generation-webui. Set it up, then open Lounge's
settings → **Tidy up**, choose the server type, press **Test**, and pick models (or leave them on
Automatic).

If the address is left empty, Tidy looks on the Stash computer and the Docker host by itself:
`localhost`, `host.docker.internal`, a container called `ollama`, and the default Docker bridge, on each
server's usual port.

## Ollama on the same computer as Stash

1. Install Ollama from https://ollama.com.
2. Download models, for example a vision model and a text model:
   ```
   ollama pull gemma3:12b
   ollama pull qwen3:8b
   ```
   (Uncensored community versions are on ollama.com and Hugging Face; see [HARDWARE.md](HARDWARE.md#which-models).)
3. **Stash in Docker?** The container can't reach `localhost` on the host. Either start Ollama listening on all
   addresses (`OLLAMA_HOST=0.0.0.0`) so `host.docker.internal` or `172.17.0.1` works (on Linux, add
   `extra_hosts: ["host.docker.internal:host-gateway"]` to Stash's compose service), or run Ollama as a container
   on the same Docker network as Stash and call it `ollama`.

## Ollama in Docker next to Stash

```yaml
services:
  ollama:
    image: ollama/ollama
    container_name: ollama
    volumes:
      - ollama:/root/.ollama
    deploy:              # NVIDIA graphics card; leave out for CPU only
      resources:
        reservations:
          devices: [{ driver: nvidia, count: all, capabilities: [gpu] }]
volumes:
  ollama:
```

Put it on the same network as Stash; Tidy finds it at `http://ollama:11434`.

## Another computer

Running the AI on a gaming PC or Mac is often the best option.

- **Ollama:** set `OLLAMA_HOST=0.0.0.0` before starting it (on Windows: System → Environment variables, then
  restart Ollama) so it accepts connections from other computers. Address: `http://<that computer's IP>:11434`.
- **LM Studio:** Developer tab → start the server, and switch on "Serve on local network". Address:
  `http://<IP>:1234`, server type "OpenAI-compatible".
- Allow the port through that computer's firewall, and give it a fixed IP address in your router so the address
  doesn't change.

## Other OpenAI-compatible servers

| Server | Usual address | Notes |
|---|---|---|
| LM Studio | `http://<IP>:1234` | Load a model in LM Studio first; vision models are marked with an eye. |
| llama.cpp | `http://<IP>:8080` | `llama-server -m model.gguf --host 0.0.0.0` (add `--mmproj` for vision models). |
| KoboldCpp | `http://<IP>:5001` | Its OpenAI-compatible API is on by default. |
| vLLM | `http://<IP>:8000` | Add `--api-key` only if you want one; enter it in Tidy's settings. |

Tidy asks for structured JSON answers; servers that don't support that still work, a little less reliably.

## Troubleshooting

- **"Couldn't reach …"**: the address or port is wrong, the server only listens on `localhost`, or a firewall
  blocks it. Try opening `http://<address>/api/tags` (Ollama) or `http://<address>/v1/models` from the Stash
  computer.
- **Very slow:** the model doesn't fit in the graphics card's memory, or another program (an image generator, a
  game) is using it. Use a smaller model, or close the other program.
- **Bland or refused titles:** use an uncensored model.
