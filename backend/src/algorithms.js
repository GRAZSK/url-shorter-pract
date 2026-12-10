// algorithms.js
const CHARS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

// 1. Base62 Кодирование / Декодирование
function encodeBase62(num) {
    if (num === 0) return CHARS[0];
    let res = '';
    while (num > 0) {
        res = CHARS[num % 62] + res;
        num = Math.floor(num / 62);
    }
    return res;
}

function decodeBase62(str) {
    let res = 0;
    for (let i = 0; i < str.length; i++) {
        res = res * 62 + CHARS.indexOf(str[i]);
    }
    return res;
}

// 2. LRU Cache (Двусвязный список + Хэш-таблица)
class Node {
    constructor(key, value) {
        this.key = key;
        this.value = value;
        this.prev = null;
        this.next = null;
    }
}

class LRUCache {
    constructor(capacity) {
        this.capacity = capacity;
        this.map = new Map(); // Хэш-таблица для O(1) поиска
        this.head = new Node(0, 0); // Фиктивный голова
        this.tail = new Node(0, 0); // Фиктивный хвост
        this.head.next = this.tail;
        this.tail.prev = this.head;
    }

    _remove(node) {
        node.prev.next = node.next;
        node.next.prev = node.prev;
    }

    _add(node) {
        // Добавляем сразу после head (самый новый)
        node.next = this.head.next;
        node.prev = this.head;
        this.head.next.prev = node;
        this.head.next = node;
    }

    get(key) {
        if (this.map.has(key)) {
            const node = this.map.get(key);
            this._remove(node);
            this._add(node); // Перемещаем в начало как недавно использованный
            return node.value;
        }
        return null;
    }

    put(key, value) {
        if (this.map.has(key)) {
            this._remove(this.map.get(key));
        } else if (this.map.size >= this.capacity) {
            // Вытесняем самый старый (перед tail)
            const lru = this.tail.prev;
            this._remove(lru);
            this.map.delete(lru.key);
        }
        const newNode = new Node(key, value);
        this._add(newNode);
        this.map.set(key, newNode);
    }

    delete(key) {
        if (this.map.has(key)) {
            this._remove(this.map.get(key));
            this.map.delete(key);
        }
    }
}

module.exports = { encodeBase62, decodeBase62, LRUCache };