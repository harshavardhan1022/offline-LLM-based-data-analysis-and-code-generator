"""Data cleaning suggestions, preview/apply transforms, dataset comparison, and interactive exploration."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from .data_engine import _sanitize_value, profile_dataframe


def detect_cleaning_suggestions(df: pd.DataFrame) -> list[dict[str, Any]]:
    suggestions: list[dict[str, Any]] = []
    row_count = len(df)
    if row_count == 0:
        return suggestions

    # 1. Duplicate rows
    dup_count = int(df.duplicated().sum())
    if dup_count > 0:
        suggestions.append(
            {
                "id": "dup-all",
                "category": "duplicates",
                "severity": "medium",
                "column": None,
                "affected_count": dup_count,
                "title": f"Remove {dup_count:,} duplicate row(s)",
                "description": f"Found {dup_count:,} exact duplicate row(s) out of {row_count:,} total rows.",
                "recommended_action": {"action": "drop_duplicates", "column": None},
                "alternatives": [],
            }
        )

    for col in df.columns:
        series = df[col]
        missing = int(series.isna().sum())

        # 2. Missing values
        if missing > 0:
            pct = round((missing / row_count) * 100, 1)
            is_num = pd.api.types.is_numeric_dtype(series)
            rec_action = "fill_median" if is_num else "fill_mode"
            rec_label = (
                f"Fill missing values in '{col}' with median"
                if is_num
                else f"Fill missing values in '{col}' with most common value"
            )
            suggestions.append(
                {
                    "id": f"missing-{col}",
                    "category": "missing",
                    "severity": "high" if pct >= 20 else "medium",
                    "column": col,
                    "affected_count": missing,
                    "title": rec_label,
                    "description": f"Column '{col}' has {missing:,} empty cell(s) ({pct}%).",
                    "recommended_action": {"action": rec_action, "column": col},
                    "alternatives": [
                        {"label": "Drop rows with missing value", "action": "drop_missing_rows", "column": col}
                    ],
                }
            )

        # 3. Inconsistent categories (leading/trailing spaces or mixed case variants)
        if pd.api.types.is_object_dtype(series) or pd.api.types.is_string_dtype(series):
            non_null = series.dropna().astype(str)
            if not non_null.empty and non_null.nunique() <= 80:
                stripped = non_null.str.strip()
                has_ws = int((non_null != stripped).sum())
                raw_unique = int(non_null.nunique())
                norm_unique = int(stripped.str.lower().nunique())
                case_collisions = max(0, raw_unique - norm_unique)
                if has_ws > 0 or case_collisions > 0:
                    affected = has_ws if has_ws > 0 else case_collisions
                    suggestions.append(
                        {
                            "id": f"cat-{col}",
                            "category": "inconsistent_categories",
                            "severity": "low",
                            "column": col,
                            "affected_count": affected,
                            "title": f"Standardize spacing and casing in '{col}'",
                            "description": (
                                f"Detected {raw_unique} raw value(s) collapsing to {norm_unique} "
                                f"normalized value(s) due to extra spaces or letter casing."
                            ),
                            "recommended_action": {"action": "normalize_text", "column": col},
                            "alternatives": [],
                        }
                    )

        # 4. Unusual / outlier values (IQR rule on numeric columns with >= 8 non-null rows)
        if pd.api.types.is_numeric_dtype(series) and not pd.api.types.is_bool_dtype(series):
            nums = pd.to_numeric(series, errors="coerce").dropna()
            if len(nums) >= 8 and nums.nunique() >= 4:
                q1 = float(nums.quantile(0.25))
                q3 = float(nums.quantile(0.75))
                iqr = q3 - q1
                if iqr > 0:
                    low_bound = q1 - 1.5 * iqr
                    high_bound = q3 + 1.5 * iqr
                    outliers = int(((nums < low_bound) | (nums > high_bound)).sum())
                    if outliers > 0:
                        suggestions.append(
                            {
                                "id": f"outlier-{col}",
                                "category": "unusual_values",
                                "severity": "low",
                                "column": col,
                                "affected_count": outliers,
                                "title": f"Cap {outliers:,} unusual value(s) in '{col}'",
                                "description": (
                                    f"Found {outliers:,} value(s) outside the typical IQR range "
                                    f"[{low_bound:.2f}, {high_bound:.2f}]."
                                ),
                                "recommended_action": {"action": "cap_outliers_iqr", "column": col},
                                "alternatives": [],
                            }
                        )

    return suggestions


def apply_cleaning_actions(
    df: pd.DataFrame, actions: list[dict[str, Any]]
) -> tuple[pd.DataFrame, dict[str, Any]]:
    before_rows = int(len(df))
    before_missing = int(df.isna().sum().sum())
    before_dups = int(df.duplicated().sum())

    cleaned = df.copy()
    applied_notes: list[str] = []

    for item in actions:
        action = item.get("action")
        col = item.get("column")

        if action == "drop_duplicates":
            before = len(cleaned)
            cleaned = cleaned.drop_duplicates().reset_index(drop=True)
            removed = before - len(cleaned)
            applied_notes.append(f"Removed {removed:,} duplicate row(s).")
            continue

        if not col or col not in cleaned.columns:
            continue

        if action == "fill_median":
            nums = pd.to_numeric(cleaned[col], errors="coerce")
            if nums.notna().any():
                med = float(nums.median())
                count = int(cleaned[col].isna().sum())
                cleaned[col] = nums.fillna(med)
                applied_notes.append(f"Filled {count:,} missing value(s) in '{col}' with median ({med:.3g}).")

        elif action == "fill_mode":
            non_null = cleaned[col].dropna()
            if not non_null.empty:
                mode_val = non_null.mode().iloc[0]
                count = int(cleaned[col].isna().sum())
                cleaned[col] = cleaned[col].fillna(mode_val)
                applied_notes.append(f"Filled {count:,} missing value(s) in '{col}' with '{mode_val}'.")

        elif action == "drop_missing_rows":
            before = len(cleaned)
            cleaned = cleaned.dropna(subset=[col]).reset_index(drop=True)
            removed = before - len(cleaned)
            applied_notes.append(f"Dropped {removed:,} row(s) with missing '{col}'.")

        elif action == "normalize_text":
            mask = cleaned[col].notna()
            cleaned.loc[mask, col] = (
                cleaned.loc[mask, col].astype(str).str.strip().str.replace(r"\s+", " ", regex=True).str.title()
            )
            applied_notes.append(f"Standardized spacing and title casing in '{col}'.")

        elif action == "cap_outliers_iqr":
            nums = pd.to_numeric(cleaned[col], errors="coerce")
            valid = nums.dropna()
            if len(valid) >= 4:
                q1 = float(valid.quantile(0.25))
                q3 = float(valid.quantile(0.75))
                iqr = q3 - q1
                if iqr > 0:
                    low = q1 - 1.5 * iqr
                    high = q3 + 1.5 * iqr
                    clipped_count = int(((nums < low) | (nums > high)).sum())
                    cleaned[col] = nums.clip(lower=low, upper=high)
                    applied_notes.append(
                        f"Capped {clipped_count:,} unusual value(s) in '{col}' to [{low:.2f}, {high:.2f}]."
                    )

    after_rows = int(len(cleaned))
    after_missing = int(cleaned.isna().sum().sum())
    after_dups = int(cleaned.duplicated().sum())

    preview_rows = [
        {c: _sanitize_value(row[c]) for c in cleaned.columns}
        for _, row in cleaned.head(20).iterrows()
    ]

    summary = {
        "before": {
            "row_count": before_rows,
            "missing_cell_count": before_missing,
            "duplicate_rows": before_dups,
        },
        "after": {
            "row_count": after_rows,
            "missing_cell_count": after_missing,
            "duplicate_rows": after_dups,
        },
        "applied_notes": applied_notes,
        "preview_columns": list(cleaned.columns),
        "preview_rows": preview_rows,
    }
    return cleaned, summary


def explore_dataframe(
    df: pd.DataFrame,
    *,
    chart_type: str,
    x_column: str,
    y_column: str | None,
    aggregation: str,
    filters: list[dict[str, Any]],
    limit: int,
) -> dict[str, Any]:
    if x_column not in df.columns:
        raise ValueError(f"Column '{x_column}' was not found in this dataset.")
    if y_column and y_column not in df.columns:
        raise ValueError(f"Column '{y_column}' was not found in this dataset.")

    filtered = df.copy()
    for f in filters:
        col = f.get("column")
        if not col or col not in filtered.columns:
            continue
        op = f.get("operator", "eq")
        val = str(f.get("value", "")).strip()
        series = filtered[col]

        if op == "not_empty":
            filtered = filtered[series.notna() & (series.astype(str).str.strip() != "")]
        elif op == "eq" and val != "":
            filtered = filtered[series.astype(str).str.lower() == val.lower()]
        elif op == "contains" and val != "":
            filtered = filtered[series.astype(str).str.lower().str.contains(val.lower(), regex=False, na=False)]
        elif op in {"gt", "lt"} and val != "":
            try:
                num_val = float(val)
                nums = pd.to_numeric(series, errors="coerce")
                filtered = filtered[nums > num_val] if op == "gt" else filtered[nums < num_val]
            except ValueError:
                continue

    points: list[dict[str, Any]] = []
    if chart_type == "histogram":
        nums = pd.to_numeric(filtered[x_column], errors="coerce").dropna()
        if not nums.empty:
            bins_n = min(max(4, int(np.sqrt(len(nums)))), limit)
            counts, edges = np.histogram(nums, bins=bins_n)
            for i, count in enumerate(counts):
                points.append(
                    {
                        "label": f"{edges[i]:.1f}-{edges[i + 1]:.1f}",
                        "value": int(count),
                    }
                )
    elif chart_type == "scatter":
        y_col = y_column or x_column
        x_nums = pd.to_numeric(filtered[x_column], errors="coerce")
        y_nums = pd.to_numeric(filtered[y_col], errors="coerce")
        valid = pd.DataFrame({"x": x_nums, "y": y_nums}).dropna().head(min(limit * 4, 150))
        for _, row in valid.iterrows():
            points.append(
                {
                    "x": round(float(row["x"]), 4),
                    "y": round(float(row["y"]), 4),
                    "label": f"({row['x']:.2f}, {row['y']:.2f})",
                    "value": round(float(row["y"]), 4),
                }
            )
    else:
        # bar, horizontal_bar, line
        if aggregation == "count" or not y_column:
            vc = filtered[x_column].fillna("(empty)").astype(str).value_counts().head(limit)
            if chart_type == "line":
                vc = vc.sort_index()
            points = [{"label": str(k)[:36], "value": int(v)} for k, v in vc.items()]
        else:
            temp = filtered[[x_column, y_column]].copy()
            temp[y_column] = pd.to_numeric(temp[y_column], errors="coerce")
            temp = temp.dropna(subset=[y_column])
            if not temp.empty:
                grouped = temp.groupby(temp[x_column].fillna("(empty)").astype(str))[y_column]
                agg_series = getattr(grouped, aggregation)()
                if chart_type == "line":
                    agg_series = agg_series.sort_index().head(limit)
                else:
                    agg_series = agg_series.sort_values(ascending=False).head(limit)
                points = [
                    {"label": str(k)[:36], "value": round(float(v), 3)}
                    for k, v in agg_series.items()
                    if not (math.isnan(float(v)) or math.isinf(float(v)))
                ]

    preview_rows = [
        {c: _sanitize_value(row[c]) for c in filtered.columns}
        for _, row in filtered.head(25).iterrows()
    ]

    return {
        "chart_type": chart_type,
        "x_column": x_column,
        "y_column": y_column,
        "aggregation": aggregation,
        "filtered_row_count": int(len(filtered)),
        "total_row_count": int(len(df)),
        "points": points,
        "preview_columns": list(filtered.columns),
        "preview_rows": preview_rows,
    }


def compare_dataframes(
    base_df: pd.DataFrame,
    target_df: pd.DataFrame,
    *,
    base_name: str,
    target_name: str,
    key_column: str | None = None,
) -> dict[str, Any]:
    base_cols = list(base_df.columns)
    target_cols = list(target_df.columns)
    added_columns = [c for c in target_cols if c not in base_cols]
    removed_columns = [c for c in base_cols if c not in target_cols]
    common_columns = [c for c in base_cols if c in target_cols]

    # Row-level comparison
    added_rows_sample: list[dict[str, Any]] = []
    removed_rows_sample: list[dict[str, Any]] = []
    changed_values_sample: list[dict[str, Any]] = []
    added_row_count = 0
    removed_row_count = 0
    changed_row_count = 0

    if key_column and key_column in common_columns:
        b_indexed = base_df.drop_duplicates(subset=[key_column]).set_index(
            base_df.drop_duplicates(subset=[key_column])[key_column].astype(str)
        )
        t_indexed = target_df.drop_duplicates(subset=[key_column]).set_index(
            target_df.drop_duplicates(subset=[key_column])[key_column].astype(str)
        )
        b_keys = set(b_indexed.index)
        t_keys = set(t_indexed.index)
        added_keys = sorted(t_keys - b_keys)
        removed_keys = sorted(b_keys - t_keys)
        shared_keys = sorted(b_keys & t_keys)

        added_row_count = len(added_keys)
        removed_row_count = len(removed_keys)

        for k in added_keys[:10]:
            row = t_indexed.loc[k]
            added_rows_sample.append({c: _sanitize_value(row[c]) for c in target_cols[:8]})
        for k in removed_keys[:10]:
            row = b_indexed.loc[k]
            removed_rows_sample.append({c: _sanitize_value(row[c]) for c in base_cols[:8]})

        compare_cols = [c for c in common_columns if c != key_column][:15]
        for k in shared_keys[:500]:
            b_row = b_indexed.loc[k]
            t_row = t_indexed.loc[k]
            diffs = []
            for c in compare_cols:
                bv = _sanitize_value(b_row[c])
                tv = _sanitize_value(t_row[c])
                if bv != tv:
                    diffs.append({"column": c, "before": bv, "after": tv})
            if diffs:
                changed_row_count += 1
                if len(changed_values_sample) < 15:
                    changed_values_sample.append({"key": k, "changes": diffs[:5]})
    else:
        # Row-signature comparison on common columns
        if common_columns:
            b_sigs = base_df[common_columns].fillna("__NA__").astype(str).agg("|".join, axis=1)
            t_sigs = target_df[common_columns].fillna("__NA__").astype(str).agg("|".join, axis=1)
            b_set = set(b_sigs)
            t_set = set(t_sigs)
            added_mask = ~t_sigs.isin(b_set)
            removed_mask = ~b_sigs.isin(t_set)
            added_row_count = int(added_mask.sum())
            removed_row_count = int(removed_mask.sum())
            for _, row in target_df[added_mask].head(10).iterrows():
                added_rows_sample.append({c: _sanitize_value(row[c]) for c in target_cols[:8]})
            for _, row in base_df[removed_mask].head(10).iterrows():
                removed_rows_sample.append({c: _sanitize_value(row[c]) for c in base_cols[:8]})

    # Summary statistics shifts on common numeric columns
    base_prof = profile_dataframe(base_df)
    target_prof = profile_dataframe(target_df)
    base_num_map = {s["column"]: s for s in base_prof["numeric_summary"]}
    target_num_map = {s["column"]: s for s in target_prof["numeric_summary"]}

    stat_shifts: list[dict[str, Any]] = []
    for col in common_columns:
        if col in base_num_map and col in target_num_map:
            bs = base_num_map[col]
            ts = target_num_map[col]
            b_mean = bs.get("mean")
            t_mean = ts.get("mean")
            mean_delta = (
                round(float(t_mean) - float(b_mean), 4)
                if b_mean is not None and t_mean is not None
                else None
            )
            stat_shifts.append(
                {
                    "column": col,
                    "base_mean": b_mean,
                    "target_mean": t_mean,
                    "mean_delta": mean_delta,
                    "base_median": bs.get("median"),
                    "target_median": ts.get("median"),
                    "base_min": bs.get("min"),
                    "target_min": ts.get("min"),
                    "base_max": bs.get("max"),
                    "target_max": ts.get("max"),
                }
            )

    return {
        "base_name": base_name,
        "target_name": target_name,
        "key_column": key_column,
        "summary": {
            "base_rows": int(len(base_df)),
            "target_rows": int(len(target_df)),
            "row_delta": int(len(target_df) - len(base_df)),
            "base_cols": len(base_cols),
            "target_cols": len(target_cols),
            "added_columns": added_columns,
            "removed_columns": removed_columns,
            "common_columns": common_columns,
            "added_row_count": added_row_count,
            "removed_row_count": removed_row_count,
            "changed_row_count": changed_row_count,
        },
        "stat_shifts": stat_shifts,
        "added_rows_sample": added_rows_sample,
        "removed_rows_sample": removed_rows_sample,
        "changed_values_sample": changed_values_sample,
    }
