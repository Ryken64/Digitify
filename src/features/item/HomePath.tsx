import { Fragment } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import type { ItemDetail } from "../../lib/api";

/** Category › collections links for an item: it can be in several (D-185). */
export function HomePath({ item }: { item: ItemDetail }) {
  return (
    <span className="crumbs">
      <Link to="/library/$scope" params={{ scope: item.category }}>
        {item.categoryName}
      </Link>
      {item.collections.length > 0 && <ChevronRight size={14} strokeWidth={2.6} aria-hidden />}
      {item.collections.length > 0 && (
        <span>
          {item.collections.map((collection, index) => (
            <Fragment key={collection.id}>
              {index > 0 && ", "}
              <Link to="/library/$scope" params={{ scope: item.category }} search={{ tab: "collections", collection: collection.id }}>
                {collection.name}
              </Link>
            </Fragment>
          ))}
        </span>
      )}
    </span>
  );
}
