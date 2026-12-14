$env:KEY_DIR='./.local/test'
$env:WEB_PORT='5188'
$env:DB_PORT='5448'
$env:GOOGLE_CLIENT_ID=''
$env:GEMINI_API_KEY=''
docker compose -p submittery8test up -d --wait db cache
docker compose -p submittery8test run --rm --no-deps init
docker compose -p submittery8test up -d --no-build
