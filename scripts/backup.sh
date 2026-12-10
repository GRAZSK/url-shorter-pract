# Использование:
#   ./scripts/backup.sh              # обычный бэкап
#   ./scripts/backup.sh --keep 7     # бэкап + удалить файлы старше 7 дней
# ============================================

set -e  # Остановка при любой ошибке

# Определяем корень проекта (папка, где лежит docker-compose.yml)
PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

BACKUP_DIR="$PROJECT_ROOT/backups"
TIMESTAMP=$(date +"%Y-%m-%d_%H-%M-%S")
BACKUP_FILE="$BACKUP_DIR/shortener_db_$TIMESTAMP.sql"
LOG_FILE="$PROJECT_ROOT/logs/backup.log"

# Цвета для вывода (если терминал поддерживает)
if [ -t 1 ] && [ -z "$NO_COLOR" ]; then
    GREEN='\033[0;32m'
    RED='\033[0;31m'
    YELLOW='\033[1;33m'
    NC='\033[0m'
else
    GREEN='' RED='' YELLOW='' NC=''
fi

# Создаём папки
mkdir -p "$BACKUP_DIR"
mkdir -p "$(dirname "$LOG_FILE")"

log() {
    echo "[$(date +"%Y-%m-%d %H:%M:%S")] $1" | tee -a "$LOG_FILE"
}

echo -e "${YELLOW}🗄  Запуск резервного копирования PostgreSQL...${NC}"
log "=== Начало бэкапа ==="

# Проверка: запущен ли контейнер с БД
if ! docker compose ps db 2>/dev/null | grep -q "running"; then
    echo -e "${RED} Ошибка: контейнер db не запущен${NC}"
    log "ОШИБКА: контейнер db не запущен"
    exit 1
fi

# Проверка: доступен ли докер
if ! docker info > /dev/null 2>&1; then
    echo -e "${RED} Ошибка: Docker не запущен${NC}"
    log "ОШИБКА: Docker не запущен"
    exit 1
fi

echo "Создаю дамп: $BACKUP_FILE"

# Делаем дамп через docker compose exec (надёжнее, чем docker exec + поиск имени)
# -T отключает TTY, чтобы в файл не попали управляющие символы
docker compose exec -T db pg_dump -U postgres -d shortener --clean --if-exists > "$BACKUP_FILE"

# Проверка результата
if [ $? -eq 0 ] && [ -s "$BACKUP_FILE" ]; then
    SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
    echo -e "${GREEN} Бэкап успешно создан: $BACKUP_FILE ($SIZE)${NC}"
    log "УСПЕХ: $BACKUP_FILE ($SIZE)"
else
    echo -e "${RED}❌ Бэкап пустой или не создан${NC}"
    log "ОШИБКА: пустой файл $BACKUP_FILE"
    rm -f "$BACKUP_FILE"
    exit 1
fi

# Опциональная ротация: удаление старых бэкапов
KEEP_DAYS=0
if [ "$1" == "--keep" ] && [ -n "$2" ]; then
    KEEP_DAYS=$2
    echo "🧹 Удаляю бэкапы старше $KEEP_DAYS дней..."
    find "$BACKUP_DIR" -name "shortener_db_*.sql" -type f -mtime +$KEEP_DAYS -delete
    REMOVED=$(find "$BACKUP_DIR" -name "shortener_db_*.sql" -type f | wc -l)
    echo "   Осталось файлов: $REMOVED"
    log "Ротация: удалены файлы старше $KEEP_DAYS дней"
fi

# Список всех бэкапов
echo ""
echo " Все бэкапы в $BACKUP_DIR:"
ls -lh "$BACKUP_DIR"/shortener_db_*.sql 2>/dev/null | tail -5

log "=== Завершение бэкапа ==="
echo -e "${GREEN} Готово!${NC}"