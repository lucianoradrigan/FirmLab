import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useUserParts } from "@/platform/user-parts";
import { Button } from "@/ui/Button";
import { deletePart } from "./api";

/** On an added part's page: removes it from the server (only for those who may add parts). */
export function DeletePartButton({ id, name }: { readonly id: string; readonly name: string }) {
  const { t } = useTranslation("parts");
  const navigate = useNavigate();
  const { canEdit, live } = useUserParts();
  const [failed, setFailed] = useState(false);
  if (!canEdit || !live) return null;
  return (
    <>
      <Button
        onClick={() => {
          if (!window.confirm(t("page.deleteConfirm", { name }))) return;
          void deletePart(id).then((ok) => (ok ? void navigate("/parts") : setFailed(true)));
        }}
      >
        {t("page.delete")}
      </Button>
      {failed && <span role="alert"> {t("page.deleteFailed")}</span>}
    </>
  );
}
