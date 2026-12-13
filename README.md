# Multilink Server

Every single music multilink service went down because Spotify changed their API rate limits. So, here's something you can host yourself. Scrapes data from Spotify, Bandcamp, Apple Music and Deezer; for Apple Music and Tidal you need developer credentials. The API is protected by a token, so you can keep it private or share it with friends. Wouldn't recommend running it with thousands of requests per minute, but should be fine as a personal service.

## What this service does

Multilink Server is a Node.js/TypeScript API that takes a Spotify, Bandcamp, Apple Music, Deezer, or Tidal album or track URL and returns matching links for other music platforms. The API is documented at `/docs`, and the generated OpenAPI document is available at `/openapi.json`.

Deezer and Tidal inputs support standard album and track URLs, such as `https://www.deezer.com/album/123` and `https://tidal.com/browse/track/123`. Shortened share links are not supported. Tidal input lookups use the configured developer credentials and the US catalog.

## Deployment requirements

### Runtime stack

- Docker with Buildx support
- Docker Compose on the deployment host
- A Linux host reachable over SSH
- Node.js 22 only if you want to run the app outside Docker

### Network and hosting

The production compose file binds the container to `127.0.0.1:${EXTERNAL_PORT}:3000`, so the service is only exposed on localhost by default. For a public deployment, put it behind a reverse proxy such as Nginx, Caddy, or Traefik.

### Required server files

The deployment host must contain this repository at the path referenced by the GitHub Actions secret `DEPLOY_PATH`. That directory must include:

- `docker-compose.prod.yml`
- a production `.env` file
- Apple Music private key file named `AuthKey_<APPLE_DEV_KEY_ID>.p8` (or set a custom path via `APPLE_DEV_KEY_PATH`)

## Required configuration

### GitHub Actions secrets

The CI/CD workflow publishes a Docker image to Docker Hub and then deploys it over SSH. Configure these repository secrets:

| Secret | Purpose |
| --- | --- |
| `DOCKERHUB_USERNAME` | Docker Hub username or org used for `docker login` |
| `DOCKERHUB_TOKEN` | Docker Hub access token with permission to push |
| `DOCKER_IMAGE` | Full image name, for example `frailtynine/multilink-server:latest` |
| `SERVER_HOST` | SSH host for the deployment machine |
| `SERVER_USER` | SSH username |
| `SSH_PRIVATE_KEY` | Private key used by the deploy action |
| `SERVER_PASSWORD` | SSH key passphrase if the key is encrypted |
| `DEPLOY_PATH` | Absolute path to the checked-out app on the server |

`DOCKER_IMAGE` must match the Docker Hub namespace you authenticate with. Example: if `DOCKERHUB_USERNAME` is `frailtynine`, use an image such as `frailtynine/multilink-server:latest`.

### Production `.env`

Create a `.env` file on the deployment host with the values your runtime needs:

| Variable | Required | Notes |
| --- | --- | --- |
| `PORT` | No | Defaults to `3000` inside the container |
| `EXTERNAL_PORT` | No | Host port mapped to container port 3000 |
| `API_TOKEN` | Yes | Required for authenticated API access |
| `APPLE_MUSIC_REGION` | No | Apple Music storefront region code (for example `us`, `ru`). Defaults to `us` |
| `APPLE_DEV_TEAM_ID` | Yes | Apple Developer Team ID used to sign Apple Music developer token |
| `APPLE_DEV_KEY_ID` | Yes | Apple Music key id (the suffix in `AuthKey_<KEY_ID>.p8`) |
| `APPLE_DEV_KEY_PATH` | No | Optional key path override. Defaults to `AuthKey_<APPLE_DEV_KEY_ID>.p8` locally and `/run/secrets/AuthKey_<APPLE_DEV_KEY_ID>.p8` in Docker Compose |
| `TIDAL_CLIENT_ID` | Yes | Required for Tidal lookups |
| `TIDAL_CLIENT_SECRET` | Yes | Required for Tidal lookups |
| `LOG_LEVEL` | No | Defaults to `INFO` |
| `LOKI_URL` | No | Enables Loki log shipping when set |
| `LOKI_USER` | No | Loki username |
| `LOKI_API_KEY` | No | Loki API key |
| `REDIS_URL` | No | Reserved for future use |

Do not commit production secrets to the repository.

### Tidal developer credentials

Tidal lookups require a developer application and its client ID and client secret. Create an application in the [Tidal Developer Portal](https://developer.tidal.com/) and set `TIDAL_CLIENT_ID` and `TIDAL_CLIENT_SECRET` in `.env`. The server uses these credentials to obtain an access token automatically; you do not need to configure a separate Tidal token.

### Apple Music key file in Docker

Both `docker-compose.yml` and `docker-compose.prod.yml` mount the Apple key file automatically using `APPLE_DEV_KEY_ID`:

- host path: `./AuthKey_${APPLE_DEV_KEY_ID}.p8`
- container path: `/run/secrets/AuthKey_${APPLE_DEV_KEY_ID}.p8`

Make sure the key file exists next to your compose file and `.env` on the deployment host.

## CI/CD flow

On every pull request to `main`, GitHub Actions installs dependencies and runs `npm test`. On every push to `main`, it also:

1. Builds a multi-arch Docker image from `Dockerfile`
2. Pushes the image to Docker Hub using `DOCKER_IMAGE`
3. Connects to the server over SSH
4. Runs `docker compose -f docker-compose.prod.yml pull`
5. Recreates the service with `docker compose -f docker-compose.prod.yml up -d`

## Manual deployment

If you need to deploy without GitHub Actions, run this on the server from the repo directory:

```bash
export DOCKER_IMAGE=frailtynine/multilink-server:latest
docker-compose -f docker-compose.prod.yml pull
docker-compose -f docker-compose.prod.yml down
docker-compose -f docker-compose.prod.yml up -d
```

## Post-deploy checks

- `GET /openapi.json` should return HTTP 200
- `GET /docs` should load the Swagger UI
- Protected endpoints must receive the `Authorization` header with `API_TOKEN` or `Bearer <API_TOKEN>`

### Live tests with Postman

1. Fill in the 20 URL variables in `postman/Multilink.live.postman_environment.json` with real links for each service. Use a track URL for each `*_track_url`, an album URL for `*_album_url`, and a deluxe-edition album URL for `*_deluxe_url`. Each `*_non_latin_url` can be a track or album whose title or artist contains non-Latin letters. Use standard, not shortened, Deezer and Tidal URLs.
2. Optionally set a case's `*_expected_links_json` variable to a JSON object of exact response links, for example `{"appleMusicUrl":"https://music.apple.com/us/album/example/123"}`. This checks that the expected platform link was returned, including for deluxe-edition matches.
3. Install the [Postman CLI](https://learning.postman.com/docs/postman-cli/postman-cli-installation/), start the server on `localhost:3000`, and run `npm run test:live`. The runner reads `API_TOKEN` from the project's `.env`, targets `http://localhost:3000`, and removes its temporary environment file after the run. Keep the token out of the committed Postman environment file. Postman CLI options can be passed after `--`, for example `npm run test:live -- -i Spotify`.

Alternatively, import the collection and environment JSON files into the Postman app and select **Multilink Server - Live**. The app cannot read the project's `.env` directly, so set `api_token` in the Postman environment manually for app runs. Unconfigured cases are skipped before they are sent. Live requests can trigger real calls to external music services.

The tests check the HTTP response, metadata, item type, source link, and (for non-Latin cases) the presence of non-Latin letters. Cross-service links are only checked when expected links are configured; otherwise inspect those links and the server logs. Tidal and Apple Music require their developer credentials on the server.

To reject a known incorrect match, add a `*_forbidden_links_json` environment variable for the case with a JSON object mapping response fields to URLs that must not be returned. For example, `spotify_track_forbidden_links_json` rejects a known unrelated Apple Music track.

For known missing matches, `*_expected_missing_fields_json` can list response fields expected to be absent. The Spotify track case currently expects no Apple Music link: the song by `@` exists, but the catalog search did not return it among the first ten results. Revisit this expectation if the search results change.
