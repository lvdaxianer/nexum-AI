package com.nexum.workos;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class WorkosApplication {
  public static void main(String[] args) {
    SpringApplication.run(WorkosApplication.class, args);
  }
}
