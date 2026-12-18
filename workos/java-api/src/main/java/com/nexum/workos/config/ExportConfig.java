package com.nexum.workos.config;

import java.util.concurrent.ThreadPoolExecutor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * 导出线程池配置。
 *
 * <p>导出是 I/O 密集型长任务，用独立小池与业务请求隔离：核心 2、最大 4、队列 200。队列满时创建接口返回
 * 明确错误（queued 状态保留），由客户端稍后重试，绝不阻塞 Tomcat 线程。</p>
 *
 * @author lvdaxianer@yeah.net
 */
@Configuration
public class ExportConfig {
  /**
   * 导出线程池。
   *
   * @param core 核心线程数
   * @param max 最大线程数
   * @param queue 队列容量
   * @return 线程池
   */
  @Bean("exportExecutor")
  public ThreadPoolTaskExecutor exportExecutor(
      @Value("${workos.export.threads:2}") int core,
      @Value("${workos.export.max-threads:4}") int max,
      @Value("${workos.export.queue:200}") int queue) {
    ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
    executor.setCorePoolSize(core);
    executor.setMaxPoolSize(max);
    executor.setQueueCapacity(queue);
    executor.setThreadNamePrefix("export-");
    executor.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
    executor.setWaitForTasksToCompleteOnShutdown(true);
    executor.setAwaitTerminationSeconds(20);
    executor.initialize();
    return executor;
  }
}
