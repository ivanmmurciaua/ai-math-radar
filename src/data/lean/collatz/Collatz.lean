/-- One Collatz step: n/2 if n is even, 3n+1 if n is odd. -/
def collatz (n : Nat) : Nat :=
  if n % 2 == 0 then n / 2 else 3 * n + 1

/-- Apply `collatz` k times (written by hand, without Mathlib). -/
def iter (k : Nat) (n : Nat) : Nat :=
  match k with
  | 0 => n
  | k + 1 => iter k (collatz n)

/-- The conjecture: every orbit starting at n ≥ 1 reaches 1. -/
def CollatzConjecture : Prop :=
  ∀ n : Nat, n ≥ 1 → ∃ k : Nat, iter k n = 1

/-- Total stopping time, with fuel so it does not depend on the conjecture. -/
def steps (fuel n : Nat) : Option Nat :=
  match fuel with
  | 0 => none
  | fuel + 1 => if n == 1 then some 0 else (steps fuel (collatz n)).map (· + 1)

/-- Orbit of n (up to `fuel` steps). -/
def orbit (fuel n : Nat) : List Nat :=
  match fuel with
  | 0 => [n]
  | fuel + 1 => if n == 1 then [1] else n :: orbit fuel (collatz n)

#eval orbit 200 27
#eval steps 200 27   -- some 111
#eval (orbit 200 27).foldl max 0   -- 9232

/-- Concrete case: 27 reaches 1 in 111 steps. -/
theorem collatz_27 : iter 111 27 = 1 := by
  set_option maxRecDepth 100000 in decide

/-- The conjecture holds for n = 27 (the general conjecture remains open). -/
theorem collatz_holds_27 : ∃ k, iter k 27 = 1 := ⟨111, collatz_27⟩
