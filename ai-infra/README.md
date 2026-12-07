# PNTECH local AI infrastructure

This Compose stack runs the locally available `alpine/ollama:latest` image, a CPU-only Ollama image, for local development on Windows. Its API is published only on `127.0.0.1:11434`; downloaded models are stored in the named Docker volume `pntech-ai-local_ollama_models` and survive container recreation.

The container is configured for one parallel request and at most one loaded model (`OLLAMA_NUM_PARALLEL=1`, `OLLAMA_MAX_LOADED_MODELS=1`) to keep initial CPU testing conservative.

## Start

From the repository root in PowerShell:

```powershell
docker compose -f ai-infra/compose.yml up -d
```

Check that the API responds:

```powershell
Invoke-RestMethod http://127.0.0.1:11434/api/tags
```

Download a model by replacing `<model>` with a model name from the Ollama library:

```powershell
docker compose -f ai-infra/compose.yml exec ollama ollama pull <model>
```

List locally available models:

```powershell
docker compose -f ai-infra/compose.yml exec ollama ollama list
```

Stop the container without deleting model data:

```powershell
docker compose -f ai-infra/compose.yml down
```

Do not pass `--volumes` / `-v` to `down` if downloaded models should be kept. No GPU configuration is present; Ollama uses CPU in this setup. The API is not reachable from other machines, and a backend running inside a different Docker Compose project will need explicit network integration before it can access this service by container name.
