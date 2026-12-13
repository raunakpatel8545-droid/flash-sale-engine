package com.flashsale.ordersaga.repository;

import com.flashsale.ordersaga.entity.DlqEventEntity;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface DlqEventRepository extends JpaRepository<DlqEventEntity, Long> {

    @Query("SELECT d FROM DlqEventEntity d ORDER BY d.receivedAt DESC")
    List<DlqEventEntity> findRecentDlqEvents(Pageable pageable);
}
