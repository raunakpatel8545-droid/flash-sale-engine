package com.flashsale.ordersaga.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "products")
public class ProductEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false)
    private String id;

    @Column(name = "name", length = 255, nullable = false)
    private String name;

    @Column(name = "total_stock", nullable = false)
    private int totalStock;

    @Column(name = "price", precision = 12, scale = 2, nullable = false)
    private BigDecimal price;

    @Column(name = "sale_start", nullable = false)
    private Instant saleStart;

    @Column(name = "sale_end", nullable = false)
    private Instant saleEnd;

    protected ProductEntity() {
    }

    public ProductEntity(String id, String name, int totalStock, BigDecimal price, Instant saleStart, Instant saleEnd) {
        this.id = id;
        this.name = name;
        this.totalStock = totalStock;
        this.price = price;
        this.saleStart = saleStart;
        this.saleEnd = saleEnd;
    }

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public int getTotalStock() {
        return totalStock;
    }

    public BigDecimal getPrice() {
        return price;
    }

    public Instant getSaleStart() {
        return saleStart;
    }

    public Instant getSaleEnd() {
        return saleEnd;
    }
}
