package app.hisaab.android;

import java.net.URI;
import java.net.URISyntaxException;

/** Only the production site may navigate inside the app. Login uses the browser. */
final class NavigationPolicy {
    private final String appHost;

    NavigationPolicy(String appUrl) {
        appHost = URI.create(appUrl).getHost();
    }

    boolean isApp(String url) {
        return isHttpsHost(url, appHost);
    }

    boolean isDiscord(String url) {
        return isHttpsHost(url, "discord.com");
    }

    boolean isInternal(String url) {
        return isApp(url);
    }

    boolean isLogin(String url) {
        return isApp(url) && "/api/auth/login".equals(URI.create(url).getPath());
    }

    boolean isExternal(String url) {
        try {
            URI uri = new URI(url);
            String scheme = uri.getScheme();
            if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                return uri.getHost() != null && uri.getUserInfo() == null;
            }
            return "mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme);
        } catch (URISyntaxException | NullPointerException e) {
            return false;
        }
    }

    private boolean isHttpsHost(String url, String host) {
        try {
            URI uri = new URI(url);
            return "https".equalsIgnoreCase(uri.getScheme())
                    && host.equalsIgnoreCase(uri.getHost())
                    && uri.getUserInfo() == null
                    && (uri.getPort() == -1 || uri.getPort() == 443);
        } catch (URISyntaxException | NullPointerException e) {
            return false;
        }
    }
}
