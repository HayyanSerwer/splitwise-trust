package app.hisaab.android;

import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;

final class MobileSignIn {
    static final long LOGIN_TTL_MS = 10 * 60 * 1000;

    static String newVerifier() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String challenge(String verifier) {
        try {
            return Base64.getUrlEncoder().withoutPadding().encodeToString(
                    MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is required by Android", e);
        }
    }

    static boolean validCode(String code) {
        return code != null && code.matches("[A-Za-z0-9_-]{43}");
    }

    static boolean pendingValid(String verifier, long startedAt, long now) {
        return validCode(verifier) && startedAt > 0 && now >= startedAt && now - startedAt < LOGIN_TTL_MS;
    }

    static boolean isCallback(String url, String appId) {
        try {
            URI uri = new URI(url);
            return appId.equals(uri.getScheme()) && "auth".equals(uri.getHost())
                    && "/callback".equals(uri.getPath()) && uri.getPort() == -1
                    && uri.getUserInfo() == null && uri.getFragment() == null;
        } catch (URISyntaxException | NullPointerException e) {
            return false;
        }
    }
}
