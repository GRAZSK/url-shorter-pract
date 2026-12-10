
set -e

# Настройки
BASE_URL="${1:-http://localhost:3000}"
LOG_FILE="./logs/healthcheck.log"
VERBOSE=false

# Парсим флаги
for arg in "$@"; do
    if [ "$arg" == "--verbose" ]; then
        VERBOSE=true
    fi
done

mkdir -p "$(dirname "$LOG_FILE")"

# Цвета
if [ -t 1 ] && [ -z "$NO_COLOR" ]; then
    GREEN='\033[0;32m'
    RED='\033[0;31m'
    YELLOW='\033[1;33m'
    CYAN='\033[0;36m'
    NC='\033[0m'
else
    GREEN='' RED='' YELLOW='' CYAN='' NC=''
fi

log() {
    echo "[$(date +"%Y-%m-%d %H:%M:%S")] $1" | tee -a "$LOG_FILE"
}

check_endpoint() {
    local description="$1"
    local method="$2"
    local path="$3"
    local expected="$4"
    local token="$5"
    local url="${BASE_URL}${path}"

    # Собираем curl-команду
    local curl_args=(
        -s
        -o /dev/null
        -w "%{http_code}"
        --max-time 5
        -X "$method"
    )

    if [ -n "$token" ]; then
        curl_args+=(-H "Authorization: Bearer $token")
    fi

    curl_args+=("$url")

    # Выполняем запрос
    local status
    status=$(curl "${curl_args[@]}" 2>/dev/null || echo "000")

    # Сравниваем с ожидаемым
    if [ "$status" == "$expected" ]; then
        echo -e "${GREEN} $description${NC} [$status]"
        log "OK: $description -> $status"
        return 0
    else
        echo -e "${RED} $description${NC} [ожидал $expected, получил $status]"
        log "FAIL: $description -> $status (ожидал $expected)"
        return 1
    fi
}

echo -e "${CYAN} Health check сервиса: $BASE_URL${NC}"
log "=== Начало проверки ==="

FAILED=0
TOTAL=0

# --- Проверка 1: Docker контейнеры ---
echo ""
echo -e "${YELLOW} Проверка Docker контейнеров:${NC}"
TOTAL=$((TOTAL+1))
if docker compose ps --format "{{.Name}} {{.Status}}" 2>/dev/null | grep -q "running"; then
    echo -e "${GREEN} Контейнеры запущены${NC}"
    log "OK: контейнеры запущены"
else
    echo -e "${RED} Контейнеры не запущены${NC}"
    log "FAIL: контейнеры не запущены"
    FAILED=$((FAILED+1))
fi

# --- Проверка 2: Главная страница ---
echo ""
echo -e "${YELLOW} Проверка эндпоинтов:${NC}"
TOTAL=$((TOTAL+1))
check_endpoint "GET / (главная страница)" "GET" "/" "200" || FAILED=$((FAILED+1))

# --- Проверка 3: API без токена (должен вернуть 401) ---
TOTAL=$((TOTAL+1))
check_endpoint "GET /api/links без токена (401)" "GET" "/api/links" "401" || FAILED=$((FAILED+1))

# --- Проверка 4: Несуществующая ссылка (404) ---
TOTAL=$((TOTAL+1))
check_endpoint "GET /nonexistent_xyz (404)" "GET" "/nonexistent_xyz" "404" || FAILED=$((FAILED+1))

# --- Проверка 5: Регистрация с пустым телом (400) ---
TOTAL=$((TOTAL+1))
STATUS=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 \
    -X POST "${BASE_URL}/api/register" \
    -H "Content-Type: application/json" \
    -d '{}' 2>/dev/null || echo "000")
if [ "$STATUS" == "400" ] || [ "$STATUS" == "401" ]; then
    echo -e "${GREEN} POST /api/register валидация${NC} [$STATUS]"
    log "OK: register валидация -> $STATUS"
else
    echo -e "${RED} POST /api/register валидация${NC} [получил $STATUS]"
    log "FAIL: register валидация -> $STATUS"
    FAILED=$((FAILED+1))
fi

# --- Проверка 6: Полный цикл (если есть демо-пользователь) ---
echo ""
echo -e "${YELLOW} Полный цикл API (demo_user):${NC}"
TOTAL=$((TOTAL+1))

# Логин
TOKEN=$(curl -s --max-time 5 -X POST "${BASE_URL}/api/login" \
    -H "Content-Type: application/json" \
    -d '{"username":"demo_user","password":"demo_pass"}' 2>/dev/null | \
    grep -o '"token":"[^"]*"' | cut -d'"' -f4)

if [ -z "$TOKEN" ]; then
    echo -e "${YELLOW}  demo_user не найден — пропускаю полный цикл${NC}"
    log "SKIP: demo_user отсутствует"
else
    echo -e "${CYAN}   Токен получен: ${TOKEN:0:20}...${NC}"

    # Создание ссылки
    TOTAL=$((TOTAL+1))
    CHECK=$(curl -s --max-time 5 -o /dev/null -w "%{http_code}" \
        -X POST "${BASE_URL}/api/shorten" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $TOKEN" \
        -d '{"url":"https://example.com/healthcheck-test"}')
    if [ "$CHECK" == "201" ]; then
        echo -e "${GREEN} POST /api/shorten${NC} [201]"
        log "OK: shorten -> 201"
    else
        echo -e "${RED} POST /api/shorten${NC} [$CHECK]"
        log "FAIL: shorten -> $CHECK"
        FAILED=$((FAILED+1))
    fi

    # Список ссылок
    TOTAL=$((TOTAL+1))
    CHECK=$(curl -s --max-time 5 -o /dev/null -w "%{http_code}" \
        "${BASE_URL}/api/links" \
        -H "Authorization: Bearer $TOKEN")
    if [ "$CHECK" == "200" ]; then
        echo -e "${GREEN} GET /api/links${NC} [200]"
        log "OK: links list -> 200"
    else
        echo -e "${RED} GET /api/links${NC} [$CHECK]"
        log "FAIL: links list -> $CHECK"
        FAILED=$((FAILED+1))
    fi
fi


PASSED=$((TOTAL - FAILED))
if [ "$FAILED" -eq 0 ]; then
    echo -e "${GREEN} ВСЁ ХОРОШО: $PASSED/$TOTAL проверок пройдено${NC}"
    log "ИТОГ: SUCCESS ($PASSED/$TOTAL)"
    EXIT_CODE=0
else
    echo -e "${RED}  ПРОБЛЕМЫ: $FAILED из $TOTAL проверок провалились${NC}"
    log "ИТОГ: FAILURE ($FAILED/$TOTAL failed)"
    EXIT_CODE=1
fi

log " Завершение проверки "

exit $EXIT_CODE