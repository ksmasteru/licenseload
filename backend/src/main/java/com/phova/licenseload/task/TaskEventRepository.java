package com.phova.licenseload.task;

import java.util.Collection;
import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TaskEventRepository extends JpaRepository<TaskEvent, Long> {
    @Query("select e from TaskEvent e join fetch e.user where e.taskKey in :keys order by e.at, e.id")
    List<TaskEvent> findForKeys(@Param("keys") Collection<String> keys);
}
