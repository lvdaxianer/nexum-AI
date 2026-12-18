- 子 Agent 不要执行 `mvn test`（测试库共享、并行会互相 truncate）；由主 Agent 汇总后串行执行。子 Agent 必须执行编译：
  `bash script/build-lock.sh mvn -q -DskipTests test-compile`
  （脚本已固定 JDK 21；直接运行 `mvn` 会用 Homebrew JDK 27 导致 Lombok 失效。）
