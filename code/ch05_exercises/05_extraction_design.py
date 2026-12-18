"""G05原创案例：HS-SPME–GC-FID测苯酚的温时析因设计（Python 3.9+，仅标准库）。

数据是合成教学数据。运行：
    python code/ch05_exercises/05_extraction_design.py

内容：
1. 四角点全析因：条件效应、平均效应、交互系数；
2. 中心三次重复：弯曲差与纯误差；
3. 设计矩阵秩：七条记录不能分开两个平方项，补轴点后可分开；
4. 完整二次响应面：系数、无约束驻点、考察域内的边界最大预测；
5. 改换为“快速筛查≥65%”后的候选点预测。
"""
import csv
import math
from pathlib import Path

ROOT = Path(__file__).with_name("extraction_factorial.csv")
TERMS = ("intercept", "T", "t", "T*t", "T^2", "t^2")


def coded(temp, time):
    """温度40–70 °C、时间10–30 min分别编码到[-1,1]。"""
    return (temp - 55.0) / 15.0, (time - 20.0) / 10.0


def design_row(temp, time):
    a, b = coded(temp, time)
    return [1.0, a, b, a * b, a * a, b * b]


def read_data():
    with ROOT.open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    return [
        {
            "temperature": float(r["temperature_C"]),
            "time": float(r["time_min"]),
            "recovery": float(r["recovery_pct"]),
            "stage": r["stage"],
            "role": r["role"],
        }
        for r in rows
    ]


def solve(matrix, rhs):
    """带部分主元的高斯–约当消元；本练习的矩阵均非奇异。"""
    n = len(rhs)
    a = [row[:] + [value] for row, value in zip(matrix, rhs)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(a[r][col]))
        if abs(a[pivot][col]) < 1e-12:
            raise ValueError("设计矩阵奇异，参数不可辨识")
        a[col], a[pivot] = a[pivot], a[col]
        scale = a[col][col]
        a[col] = [value / scale for value in a[col]]
        for r in range(n):
            if r == col:
                continue
            factor = a[r][col]
            a[r] = [value - factor * base for value, base in zip(a[r], a[col])]
    return [row[-1] for row in a]


def rank(matrix):
    a = [row[:] for row in matrix]
    rows, cols = len(a), len(a[0])
    r = 0
    for col in range(cols):
        pivot = max(range(r, rows), key=lambda i: abs(a[i][col]), default=-1)
        if pivot < 0 or abs(a[pivot][col]) < 1e-10:
            continue
        a[r], a[pivot] = a[pivot], a[r]
        scale = a[r][col]
        a[r] = [v / scale for v in a[r]]
        for i in range(rows):
            if i != r:
                factor = a[i][col]
                a[i] = [v - factor * base for v, base in zip(a[i], a[r])]
        r += 1
        if r == rows:
            break
    return r


def least_squares(rows, terms):
    """最小二乘正规方程。terms 是 TERMS 中下标组成的列表。"""
    p = len(terms)
    xtx = [[0.0] * p for _ in range(p)]
    xty = [0.0] * p
    for obs in rows:
        source = design_row(obs["temperature"], obs["time"])
        x = [source[i] for i in terms]
        for j in range(p):
            xty[j] += x[j] * obs["recovery"]
            for k in range(p):
                xtx[j][k] += x[j] * x[k]
    beta = solve(xtx, xty)
    residuals = []
    for obs in rows:
        source = design_row(obs["temperature"], obs["time"])
        fitted = sum(beta[j] * source[terms[j]] for j in range(p))
        residuals.append(obs["recovery"] - fitted)
    return beta, sum(e * e for e in residuals)


def prediction(beta, temp, time):
    row = design_row(temp, time)
    return sum(b * x for b, x in zip(beta, row))


def stationary(beta):
    """解 ∇R=0：[[2βTT, βTt],[βTt, 2βtt]] [A,B]^T = −[βT,βt]^T。"""
    det = 4 * beta[4] * beta[5] - beta[3] ** 2
    a = (-2 * beta[5] * beta[1] + beta[3] * beta[2]) / det
    b = (beta[3] * beta[1] - 2 * beta[4] * beta[2]) / det
    return a, b, 55 + 15 * a, 20 + 10 * b, prediction(beta, 55 + 15 * a, 20 + 10 * b)


def constrained_maximum(beta):
    """在A,B∈[-1,1]上比较内点、四条边顶点和四角，返回最大预测点。"""
    candidates = []

    def add(a, b):
        if -1 - 1e-10 <= a <= 1 + 1e-10 and -1 - 1e-10 <= b <= 1 + 1e-10:
            a, b = max(-1.0, min(1.0, a)), max(-1.0, min(1.0, b))
            temp, time = 55 + 15 * a, 20 + 10 * b
            candidates.append((prediction(beta, temp, time), temp, time, a, b))

    point = stationary(beta)
    if abs(point[0]) <= 1 and abs(point[1]) <= 1:
        add(point[0], point[1])
    for b in (-1.0, 1.0):
        add(-1, b)
        add(1, b)
        add(-(beta[1] + beta[3] * b) / (2 * beta[4]), b)
    for a in (-1.0, 1.0):
        add(a, -1)
        add(a, 1)
        add(a, -(beta[2] + beta[3] * a) / (2 * beta[5]))
    return max(candidates)


def screen(beta, candidates, target):
    """Return each prediction and the quickest feasible candidate, if any."""
    rows = [(temp, time, prediction(beta, temp, time)) for temp, time in candidates]
    best = min((row for row in rows if row[2] >= target),
               key=lambda row: (row[1], row[0]), default=None)
    return rows, best


def main():
    data = read_data()
    initial = [r for r in data if r["stage"] == "initial"]
    corners = [r for r in initial if r["role"] == "corner"]
    centers = [r for r in initial if r["role"] == "center"]
    at = lambda temp, time: next(
        r["recovery"] for r in corners if r["temperature"] == temp and r["time"] == time
    )

    temp_short = at(70, 10) - at(40, 10)
    temp_long = at(70, 30) - at(40, 30)
    time_low = at(40, 30) - at(40, 10)
    time_high = at(70, 30) - at(70, 10)
    interaction = (temp_long - temp_short) / 4
    corner_mean = sum(r["recovery"] for r in corners) / len(corners)
    center_values = [r["recovery"] for r in centers]
    center_mean = sum(center_values) / len(center_values)
    center_sd = math.sqrt(sum((y - center_mean) ** 2 for y in center_values) / (len(center_values) - 1))

    print("== 四角点全析因 ==")
    print("temperature simple effects (10, 30 min):", temp_short, temp_long)
    print("time simple effects (40, 70 C):", time_low, time_high)
    print("average temperature effect, average time effect:", (temp_short + temp_long) / 2, (time_low + time_high) / 2)
    print("coded beta_T, beta_t, beta_Tt:", (temp_short + temp_long) / 4,
          (time_low + time_high) / 4, interaction)
    print("four-corner mean:", corner_mean)
    print("center values, mean, sample SD, gap:", center_values, center_mean, center_sd, center_mean - corner_mean)

    print("\n== 可辨识性 ==")
    full_initial_rank = rank([design_row(r["temperature"], r["time"]) for r in initial])
    corner_beta, corner_sse = least_squares(corners, [0, 1, 2, 3])
    print("rank of full quadratic columns on initial 7 runs:", full_initial_rank, "(six parameters)")
    print("beta0,betaT,betat,betaTt from corners:", [round(b, 6) for b in corner_beta], "SSE:", round(corner_sse, 8))
    print("bilinear prediction at center:", prediction(corner_beta + [0, 0], 55, 20))
    print("identifiable beta_TT+beta_tt = corner mean - center mean:", corner_mean - center_mean,
          "; observed center gap is its negative:", center_mean - corner_mean)

    print("\n== 补齐四个轴点：面心中心复合设计 ==")
    axial = [r for r in data if r["stage"] == "augment"]
    print("axial observed:", [(int(r["temperature"]), int(r["time"]), r["recovery"]) for r in axial])
    beta, sse = least_squares(data, [0, 1, 2, 3, 4, 5])
    initial_rows = [design_row(r["temperature"], r["time"]) for r in initial]
    print("rank with (40,20) alone added:", rank(initial_rows + [design_row(40, 20)]))
    distinct = len({(r["temperature"], r["time"]) for r in data})
    full_rank = rank([design_row(r["temperature"], r["time"]) for r in data])
    print("runs, distinct conditions, design rank:", len(data), distinct, full_rank)
    print("residual, pure error, lack-of-fit df:", len(data)-full_rank,
          len(data)-distinct, distinct-full_rank)
    print("full coefficients:", dict(zip(TERMS, [round(b, 6) for b in beta])))
    print("residual sum of squares:", round(sse, 8))
    a, b, temp, time, response = stationary(beta)
    print("unconstrained stationary (A,B,T,t,R):", round(a, 4), round(b, 4), round(temp, 2), round(time, 2), round(response, 3))
    best = constrained_maximum(beta)
    print("constrained maximum (R,T,t,A,B):", round(best[0], 4), round(best[1], 2), round(best[2], 2), round(best[3], 4), round(best[4], 4))
    print("note: t*=30 is on the upper boundary; longer times were not measured or validated.")

    print("\n== 迁移：快速筛查目标 R>=65% ==")
    candidates = [(55, 15), (60, 16), (70, 10), (45, 30)]
    target = 65
    results, fastest = screen(beta, candidates, target)
    for temp, time, value in results:
        print((temp, time), "predicted =", round(value, 4), "meets target:", value >= target)
    if fastest is None:
        print("No listed condition meets the target.")
        return
    temp, time, value = fastest
    print(f"Fastest listed candidate: ({temp},{time}); margin: {value-target:.3f} percentage points.")
    print("A confirmation must use independent samples; a fitted point prediction is not a method claim.")


if __name__ == "__main__":
    main()
