package com.recruitr.exam.repository;

import com.recruitr.exam.model.Response;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;

@Repository
public interface ResponseRepository
        extends JpaRepository<Response, Long> {
    List<Response> findBySessionId(Long sessionId);
    Optional<Response> findBySessionIdAndQuestionId(Long sessionId, Long questionId);
}
