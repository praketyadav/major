package com.recruitr.enrollment.dto;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class DriveCollegeResponse {
    private Long id;
    private Long driveId;
    private Long collegeId;
    private LocalDateTime assignedAt;
}
