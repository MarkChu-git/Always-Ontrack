/-!
# ISO dates compare as text

`isCurrentUnit` in `src/tui/data.ts` decides whether a unit has ended with
`end >= today` on two `YYYY-MM-DD` strings, relying on the comment "ISO dates
compare lexicographically". This file proves the claim for the digits of two
equal-length decimal numerals: comparing them position by position gives the
same answer as comparing the numbers. `YYYYMMDD` is such a numeral, and the two
`-` separators sit at the same positions in both strings, so they never decide
a comparison.

* T-01 `lexLt a b ↔ value a < value b` for equal-length digit lists.
-/
namespace IsoDate

/-- The number a list of decimal digits spells, most significant first. -/
def value : List Nat → Nat
  | [] => 0
  | d :: ds => d * 10 ^ ds.length + value ds

/-- Position-by-position comparison, as JavaScript compares two strings. -/
def lexLt : List Nat → List Nat → Prop
  | a :: as, b :: bs => a < b ∨ (a = b ∧ lexLt as bs)
  | _, _ => False

def Digits (ds : List Nat) : Prop := ∀ d ∈ ds, d < 10

theorem value_lt_pow (ds : List Nat) (h : Digits ds) : value ds < 10 ^ ds.length := by
  induction ds with
  | nil => simp [value]
  | cons d ds ih =>
    have hd : d < 10 := h d (by simp)
    have hrest := ih (fun x hx => h x (by simp [hx]))
    have hmul : (d + 1) * 10 ^ ds.length ≤ 10 * 10 ^ ds.length :=
      Nat.mul_le_mul_right _ (by omega)
    simp only [value, List.length_cons, Nat.pow_succ]
    rw [Nat.succ_mul] at hmul
    rw [Nat.mul_comm (10 ^ ds.length) 10]
    omega

/-- T-01 -/
theorem lexLt_iff_value_lt :
    ∀ (as bs : List Nat), as.length = bs.length → Digits as → Digits bs →
      (lexLt as bs ↔ value as < value bs) := by
  intro as
  induction as with
  | nil =>
    intro bs hlen _ _
    cases bs with
    | nil => simp [lexLt, value]
    | cons b bs => simp at hlen
  | cons a as ih =>
    intro bs hlen ha hb
    cases bs with
    | nil => simp at hlen
    | cons b bs =>
      have hlen' : as.length = bs.length := by simpa using hlen
      have has : Digits as := fun x hx => ha x (by simp [hx])
      have hbs : Digits bs := fun x hx => hb x (by simp [hx])
      have hva := value_lt_pow as has
      have hvb := value_lt_pow bs hbs
      have hrec := ih bs hlen' has hbs
      simp only [lexLt, value]
      rw [hlen'] at hva ⊢
      constructor
      · rintro (hlt | ⟨heq, hrest⟩)
        · have hmul : (a + 1) * 10 ^ bs.length ≤ b * 10 ^ bs.length :=
            Nat.mul_le_mul_right _ hlt
          rw [Nat.succ_mul] at hmul
          omega
        · subst heq
          have := hrec.mp hrest
          omega
      · intro hlt
        by_cases hab : a < b
        · exact Or.inl hab
        · by_cases heq : a = b
          · subst heq
            exact Or.inr ⟨rfl, hrec.mpr (by omega)⟩
          · have hba : b < a := by omega
            have hmul : (b + 1) * 10 ^ bs.length ≤ a * 10 ^ bs.length :=
              Nat.mul_le_mul_right _ hba
            rw [Nat.succ_mul] at hmul
            omega

/-- The comparison the TUI makes: a unit whose end date is `today` or later is current. -/
theorem end_not_before_today_iff (endDate today : List Nat)
    (hlen : endDate.length = today.length) (he : Digits endDate) (ht : Digits today) :
    ¬ lexLt endDate today ↔ value today ≤ value endDate := by
  rw [lexLt_iff_value_lt endDate today hlen he ht]
  omega

end IsoDate
