export const QUALITY_THRESHOLDS = {
  minRating: 4.0,
  minRatingCount: 50,
  minDownloads: 10000,
  minPopularity: 1000,
};

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeQuality(input = {}) {
  const rating = num(input.rating);
  const ratingCount = num(input.ratingCount ?? input.rating_count);
  const popularity = num(input.popularity ?? input.downloads ?? input.downloadCount ?? input.download_count);
  return {
    rating: rating && rating <= 5 ? rating : null,
    ratingCount: ratingCount ? Math.floor(ratingCount) : null,
    popularity: popularity ? Math.floor(popularity) : null,
    qualitySource: input.qualitySource || input.quality_source || null,
    qualityLabel: input.qualityLabel || input.quality_label || null,
    curatedClassic: Boolean(input.curatedClassic),
  };
}

export function assessQuality(input = {}) {
  const quality = normalizeQuality(input);
  if (quality.curatedClassic) {
    return { ok: true, reason: "现代白话精选", quality: { ...quality, qualityLabel: quality.qualityLabel || "现代白话精选" } };
  }
  if (quality.rating != null) {
    if (quality.rating >= QUALITY_THRESHOLDS.minRating
        && (quality.ratingCount || 0) >= QUALITY_THRESHOLDS.minRatingCount) {
      return { ok: true, reason: "高评分", quality };
    }
    return { ok: false, reason: `评分未达门槛（需≥${QUALITY_THRESHOLDS.minRating}分且≥${QUALITY_THRESHOLDS.minRatingCount}个评价）`, quality };
  }
  if (quality.popularity != null) {
    const threshold = /下载|download/i.test(quality.qualitySource || "")
      ? QUALITY_THRESHOLDS.minDownloads
      : QUALITY_THRESHOLDS.minPopularity;
    if (quality.popularity >= threshold) return { ok: true, reason: "高热度", quality };
    return { ok: false, reason: `热度未达门槛（需≥${threshold}）`, quality };
  }
  return { ok: false, reason: "无可靠评分/热度数据", quality };
}

export function qualityLabel(qualityInput = {}) {
  const quality = normalizeQuality(qualityInput);
  if (quality.qualityLabel) return quality.qualityLabel;
  if (quality.rating != null) return `评分 ${quality.rating.toFixed(1)}（${quality.ratingCount || 0}个评价）`;
  if (quality.popularity != null) return `${quality.qualitySource || "热度"} ${quality.popularity}`;
  return "";
}
