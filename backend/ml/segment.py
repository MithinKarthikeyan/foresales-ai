import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

NEED = ("date", "revenue")


def segment_customers(df: pd.DataFrame) -> dict:
    ck = "customer_id" if "customer_id" in df else ("customer_name" if "customer_name" in df else None)
    if ck is None:
        return dict(available=False, reason="Needs a customer ID or customer name column.")
    for f in NEED:
        if f not in df:
            return dict(available=False, reason=f"Needs a {f} column.")
    d = df.dropna(subset=[ck, "date", "revenue"])
    now = d["date"].max() + pd.Timedelta(days=1)
    key = "order_id" if "order_id" in d else None
    g = d.groupby(ck).agg(recency=("date", lambda x: (now - x.max()).days), monetary=("revenue", "sum"),
                          frequency=(key, "nunique") if key else ("revenue", "count"))
    if len(g) < 30:
        return dict(available=False, reason=f"Only {len(g)} customers; at least 30 are needed for meaningful segments.")
    X = StandardScaler().fit_transform(np.log1p(g[["recency", "frequency", "monetary"]].clip(lower=0)))
    best_k, best_s, best_m = None, -1, None
    for k in range(2, 6):
        km = KMeans(n_clusters=k, n_init=10, random_state=0).fit(X)
        if len(set(km.labels_)) < 2:
            continue
        sc = silhouette_score(X, km.labels_, sample_size=min(len(X), 5000), random_state=0)
        if sc > best_s:
            best_k, best_s, best_m = k, sc, km
    g["cluster"] = best_m.labels_
    prof = g.groupby("cluster").agg(customers=("monetary", "size"), recency=("recency", "mean"),
                                    frequency=("frequency", "mean"), monetary=("monetary", "mean"), total=("monetary", "sum"))
    order = prof["monetary"].rank(ascending=False).astype(int)
    names = {}
    for c, row in prof.iterrows():
        r = order[c]
        if r == 1:
            names[c] = "Top spenders"
        elif row["recency"] > prof["recency"].median() and r >= len(prof) - 0:
            names[c] = "Lapsing / low value"
        elif row["recency"] > prof["recency"].median():
            names[c] = "At risk (haven't bought lately)"
        else:
            names[c] = "Active mid-value"
    seen = {}
    segs = []
    for c, row in prof.sort_values("monetary", ascending=False).iterrows():
        nm = names[c]
        seen[nm] = seen.get(nm, 0) + 1
        segs.append(dict(segment=nm if seen[nm] == 1 else f"{nm} ({seen[nm]})", customers=int(row.customers),
                         avg_days_since_last_purchase=round(float(row.recency), 1), avg_orders=round(float(row.frequency), 2),
                         avg_spend=round(float(row.monetary), 2), total_revenue=round(float(row.total), 2),
                         share_of_revenue=round(float(row.total / prof["total"].sum() * 100), 1)))
    return dict(available=True, k=int(best_k), silhouette=round(float(best_s), 3), customers=int(len(g)),
                segments=segs, method="RFM features (recency, frequency, monetary), log-scaled, KMeans; k chosen by silhouette score")
