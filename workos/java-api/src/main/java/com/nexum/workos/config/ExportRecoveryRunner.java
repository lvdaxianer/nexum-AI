package com.nexum.workos.config;

import com.nexum.workos.service.ExportService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * 启动恢复：把上一个进程遗留的 running/queued 导出任务标记为失败，避免进度永远停在「导出中」。
 *
 * @author lvdaxianer@yeah.net
 */
@Component
public class ExportRecoveryRunner implements ApplicationRunner {
  private static final Logger log = LoggerFactory.getLogger(ExportRecoveryRunner.class);
  private final ExportService exports;

  public ExportRecoveryRunner(ExportService exports) {
    this.exports = exports;
  }

  @Override
  public void run(ApplicationArguments args) {
    int recovered = exports.recoverInterrupted();
    if (recovered > 0) log.warn("export recovery: {} interrupted jobs marked failed", recovered);
  }
}
