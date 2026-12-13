package com.flashsale.ordersaga.repository;

import com.flashsale.ordersaga.entity.OrderEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface OrderRepository extends JpaRepository<OrderEntity, String> {

    boolean existsByIdempotencyKey(String idempotencyKey);

    boolean existsByUserIdAndProductIdAndStatusIn(
            String userId,
            String productId,
            Collection<OrderEntity.OrderStatus> statuses);

    long countByProductIdAndStatus(String productId, OrderEntity.OrderStatus status);

    long countByProductIdAndStatusIn(String productId, Collection<OrderEntity.OrderStatus> statuses);

    List<OrderEntity> findByStatusAndCreatedAtBefore(
            OrderEntity.OrderStatus status,
            Instant cutoff,
            Pageable pageable);

    @Query("SELECT o FROM OrderEntity o ORDER BY o.createdAt DESC")
    List<OrderEntity> findRecentOrders(Pageable pageable);

    List<OrderEntity> findByProductIdOrderByCreatedAtDesc(String productId, Pageable pageable);

    List<OrderEntity> findByProductIdAndStatusOrderByCreatedAtDesc(
            @Param("productId") String productId,
            @Param("status") OrderEntity.OrderStatus status,
            Pageable pageable);
}
