package com.nexum.workos.domain;

import jakarta.persistence.*;
import java.time.Instant;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

@Entity
@Table(name = "feature_flags")
@Getter
@Setter
public class FeatureFlag {
  @Id
  private String key;
  private boolean enabled;
  private String description;
  private String scope;
  @UpdateTimestamp
  @Column(name = "updated_at")
  private Instant updatedAt;
}
