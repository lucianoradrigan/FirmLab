import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router";
import { courseServer, serviceOrigin } from "@/platform/services";

/**
 * Why a heavy service (the runner, the KiCad API) is not there, and the fix that fits where the guide
 * runs (Etapa 12.1): on a laptop, the install profile that brings it or the course server; with a
 * course server, that it does not answer; on a hosted guide, to tell the teacher. Never a command a
 * student on a hosted guide could not run.
 */
export function ServiceMissing({ profile }: { readonly profile: "standard" | "full" }) {
  const { t } = useTranslation("common");
  const origin = serviceOrigin();
  if (origin === "course-server") {
    return (
      <p>
        <Trans t={t} i18nKey="services.serverDown" values={{ server: courseServer() ?? "" }} components={{ code: <code />, settings: <Link to="/settings" /> }} />
      </p>
    );
  }
  if (origin === "hosted") return <p>{t("services.hostedDown")}</p>;
  return (
    <p>
      <Trans
        t={t}
        i18nKey="services.install"
        values={{ profile: t(`services.profiles.${profile}`), command: `embedded-ia install --profile ${profile}` }}
        components={{ b: <b />, code: <code />, settings: <Link to="/settings" /> }}
      />
    </p>
  );
}
