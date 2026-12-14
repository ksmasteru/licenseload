package com.phova.licenseload.design;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DesignEventRepository extends JpaRepository<DesignEvent, Long> {
    @Query("select e from DesignEvent e join fetch e.user order by e.effective, e.id")
    List<DesignEvent> findAllOrdered();

    @Query("select e from DesignEvent e join fetch e.user where e.designId = :id order by e.effective, e.id")
    List<DesignEvent> findForDesign(@Param("id") long designId);
}
