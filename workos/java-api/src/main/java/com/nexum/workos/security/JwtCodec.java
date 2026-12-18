package com.nexum.workos.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nexum.workos.common.ApiException;
import com.nexum.workos.common.ErrorCode;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.stereotype.Component;

@Component
public class JwtCodec {
  private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
  private static final Base64.Decoder DECODER = Base64.getUrlDecoder();

  private final ObjectMapper mapper;
  private final SecretKeySpec key;

  public JwtCodec(ObjectMapper mapper, AuthProperties properties) {
    this.mapper = mapper;
    this.key = new SecretKeySpec(properties.jwtSecret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
  }

  public record Claims(UUID userId, UUID sessionId, Instant expiresAt) {}

  public String issue(UUID userId, UUID sessionId, Instant expiresAt) {
    try {
      String header = encode(mapper.writeValueAsBytes(Map.of("alg", "HS256", "typ", "JWT")));
      String payload = encode(mapper.writeValueAsBytes(Map.of(
          "sub", userId.toString(),
          "sid", sessionId.toString(),
          "exp", expiresAt.getEpochSecond())));
      String signingInput = header + "." + payload;
      return signingInput + "." + encode(sign(signingInput));
    } catch (Exception e) {
      throw new IllegalStateException("failed to issue token", e);
    }
  }

  @SuppressWarnings("unchecked")
  public Claims parse(String token) {
    String[] parts = token.split("\\.");
    if (parts.length != 3) throw new ApiException(ErrorCode.UNAUTHORIZED, "令牌格式错误");
    try {
      String signingInput = parts[0] + "." + parts[1];
      byte[] expected = sign(signingInput);
      // Base64 解码失败也必须按 401 处理，不能外溢成 500
      byte[] actual = DECODER.decode(parts[2]);
      if (!java.security.MessageDigest.isEqual(expected, actual)) {
        throw new ApiException(ErrorCode.UNAUTHORIZED, "令牌签名无效");
      }
      Map<String, Object> payload = mapper.readValue(DECODER.decode(parts[1]), Map.class);
      Instant expiresAt = Instant.ofEpochSecond(((Number) payload.get("exp")).longValue());
      if (expiresAt.isBefore(Instant.now())) throw new ApiException(ErrorCode.UNAUTHORIZED, "会话已过期");
      return new Claims(
          UUID.fromString((String) payload.get("sub")),
          UUID.fromString((String) payload.get("sid")),
          expiresAt);
    } catch (ApiException e) {
      throw e;
    } catch (Exception e) {
      throw new ApiException(ErrorCode.UNAUTHORIZED, "令牌解析失败");
    }
  }

  private byte[] sign(String input) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(key);
      return mac.doFinal(input.getBytes(StandardCharsets.UTF_8));
    } catch (Exception e) {
      throw new IllegalStateException("failed to sign token", e);
    }
  }

  private String encode(byte[] bytes) {
    return ENCODER.encodeToString(bytes);
  }
}
