"""Trace les courbes du premier entraînement LSTM-Transformer pour le README.

Source : notebooks/eco_output_final/training_log.txt (journal écrit par
notebooks/train_eco.py). Aucune valeur n'est recalculée ni interpolée :
les ADE/FDE de validation ne sont mesurées qu'une époque sur cinq, seules
ces mesures sont tracées.

Usage (depuis la racine du dépôt) :
    python docs/scripts/plot_training_curves.py
"""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import pandas as pd  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
LOG = ROOT / "notebooks" / "eco_output_final" / "training_log.txt"
OUT = ROOT / "docs" / "images" / "training_curves.png"

SURFACE = "#ffffff"
INK = "#191919"
INK_2 = "#666666"
GRID = "#e6e6e6"
SERIES_1 = "#257de0"  # bleu
SERIES_2 = "#f47230"  # orange

df = pd.read_csv(LOG)
# ADE/FDE ne sont recalculées que toutes les 5 époques (epoch % 5 == 0 en base 0) ;
# entre deux mesures le journal répète la dernière valeur.
measured = df[(df["Epoch"] - 1) % 5 == 0]
best = df.loc[df["ValLoss"].idxmin()]

plt.rcParams.update({
    "font.size": 10,
    "axes.edgecolor": INK_2,
    "axes.labelcolor": INK_2,
    "xtick.color": INK_2,
    "ytick.color": INK_2,
    "axes.spines.top": False,
    "axes.spines.right": False,
})

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(10, 3.8), facecolor=SURFACE)

for ax in (ax1, ax2):
    ax.set_facecolor(SURFACE)
    ax.grid(axis="y", color=GRID, linewidth=0.8)
    ax.set_axisbelow(True)
    ax.set_xlabel("Époque")
    ax.set_xlim(0.5, df["Epoch"].max() + 0.5)

# Panneau 1 : pertes
ax1.plot(df["Epoch"], df["TrainLoss"], color=SERIES_1, lw=2, marker="o", ms=4, label="Entraînement")
ax1.plot(df["Epoch"], df["ValLoss"], color=SERIES_2, lw=2, marker="s", ms=4, label="Validation")
ax1.scatter([best["Epoch"]], [best["ValLoss"]], s=90, facecolor="none", edgecolor=INK, lw=1.2, zorder=5)
ax1.annotate(f"meilleure validation\n(époque {int(best['Epoch'])}, {best['ValLoss']:.3f})",
             xy=(best["Epoch"], best["ValLoss"]), xytext=(best["Epoch"] + 2.5, 2.3),
             color=INK, fontsize=9, arrowprops=dict(arrowstyle="-", color=INK_2, lw=0.8))
ax1.set_title("Perte (CustomLoss)", loc="left", color=INK, fontsize=11)
ax1.set_ylim(0, None)
ax1.legend(frameon=False, labelcolor=INK)

# Panneau 2 : erreurs de déplacement sur la validation
ax2.plot(measured["Epoch"], measured["ADE"] / 1000, color=SERIES_1, lw=2, marker="o", ms=6, label="ADE")
ax2.plot(measured["Epoch"], measured["FDE"] / 1000, color=SERIES_2, lw=2, marker="s", ms=6, label="FDE")
ax2.set_title("Erreur de déplacement, validation (km)", loc="left", color=INK, fontsize=11)
ax2.set_ylim(0, None)
ax2.legend(frameon=False, labelcolor=INK)

fig.text(0.01, 0.01,
         "Premier entraînement, 24 époques (arrêt anticipé). ADE/FDE mesurées une époque sur cinq. "
         "Source : notebooks/eco_output_final/training_log.txt",
         color=INK_2, fontsize=8)
fig.tight_layout(rect=(0, 0.05, 1, 1))
OUT.parent.mkdir(parents=True, exist_ok=True)
fig.savefig(OUT, dpi=150, facecolor=SURFACE)
print(f"écrit : {OUT.relative_to(ROOT)}")
