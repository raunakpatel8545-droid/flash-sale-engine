-- Flyway V1: Canonical Flash-Sale Schema (products, orders, dlq_events)
CREATE TABLE IF NOT EXISTS products (
    id VARCHAR(64) NOT NULL,
    name VARCHAR(255) NOT NULL,
    total_stock INT NOT NULL,
    price DECIMAL(12, 2) NOT NULL,
    sale_start DATETIME(6) NOT NULL,
    sale_end DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT chk_products_total_stock CHECK (total_stock >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
    order_id VARCHAR(36) NOT NULL,
    user_id VARCHAR(128) NOT NULL,
    product_id VARCHAR(64) NOT NULL,
    status VARCHAR(24) NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    PRIMARY KEY (order_id),
    UNIQUE KEY uk_orders_idempotency_key (idempotency_key),
    KEY idx_orders_product_status (product_id, status),
    KEY idx_orders_user_product (user_id, product_id),
    KEY idx_orders_status_created (status, created_at),
    CONSTRAINT chk_orders_status CHECK (status IN ('RESERVED', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
    CONSTRAINT fk_orders_product FOREIGN KEY (product_id) REFERENCES products (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dlq_events (
    id BIGINT NOT NULL AUTO_INCREMENT,
    source_topic VARCHAR(128) NOT NULL,
    partition_id INT NOT NULL,
    offset_value BIGINT NOT NULL,
    payload TEXT NOT NULL,
    error_reason VARCHAR(512),
    received_at DATETIME(6) NOT NULL,
    PRIMARY KEY (id),
    KEY idx_dlq_received_at (received_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO products (id, name, total_stock, price, sale_start, sale_end)
VALUES (
    'prod_cyber_titan_x',
    'Quantum Titan X Cyber Edition',
    100,
    19999.00,
    DATE_SUB(UTC_TIMESTAMP(6), INTERVAL 1 DAY),
    DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 365 DAY)
)
ON DUPLICATE KEY UPDATE
    name = VALUES(name),
    price = VALUES(price),
    sale_end = VALUES(sale_end);
