package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "system_configs")
@Getter
@Setter
public class SystemConfig {
  @Id
  private String key;
  private String value;
  private String description;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
}
