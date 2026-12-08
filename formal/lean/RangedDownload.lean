/-!
# Reassembling a ranged download

Model of `readRangedDownload` in `src/lib/api.ts`. doubtfire-api's
`stream_file` answers `Range: bytes=received-` with at most `cap` bytes
(10 MB) of the file from that offset; the client appends each chunk and asks
again from the byte after the last one it was given.

* D-01 against a faithful server the reassembled bytes are the file, whatever
  the cap and the file length;
* D-02 every accepted response moves the offset strictly forward, so the loop
  ends (an over-long answer is caught by the final length check, not here).
-/
namespace RangedDownload

variable {α : Type}

/-- The body `stream_file` serves for `Range: bytes=received-`. -/
def serve (cap : Nat) (content : List α) (received : Nat) : List α :=
  (content.drop received).take cap

/-- The client loop: `fuel` bounds the number of requests. -/
def reassemble (cap : Nat) (content : List α) : Nat → Nat → List α
  | 0, _ => []
  | fuel + 1, received =>
    if received < content.length then
      let chunk := serve cap content received
      chunk ++ reassemble cap content fuel (received + chunk.length)
    else []

theorem serve_length (cap : Nat) (content : List α) (received : Nat) :
    (serve cap content received).length = min cap (content.length - received) := by
  simp [serve]

theorem chunk_then_rest (cap : Nat) (content : List α) (received : Nat) :
    serve cap content received ++ content.drop (received + (serve cap content received).length)
      = content.drop received := by
  have h := List.take_append_drop cap (content.drop received)
  rw [serve_length]
  by_cases hc : cap ≤ content.length - received
  · rw [Nat.min_eq_left hc]
    simpa [serve, List.drop_drop] using h
  · have hlt : content.length - received < cap := Nat.lt_of_not_le hc
    rw [Nat.min_eq_right (Nat.le_of_lt hlt)]
    have hall : serve cap content received = content.drop received := by
      simp [serve, List.take_of_length_le, Nat.le_of_lt hlt]
    have hnil : content.drop (received + (content.length - received)) = [] := by
      apply List.drop_of_length_le
      omega
    rw [hall, hnil, List.append_nil]

theorem reassemble_eq_drop (cap : Nat) (hcap : 0 < cap) (content : List α) :
    ∀ fuel received, content.length ≤ received + fuel →
      reassemble cap content fuel received = content.drop received := by
  intro fuel
  induction fuel with
  | zero =>
    intro received h
    have : content.drop received = [] := List.drop_of_length_le (by omega)
    simp [reassemble, this]
  | succ n ih =>
    intro received h
    unfold reassemble
    by_cases hlt : received < content.length
    · simp only [hlt, ite_true]
      have hlen := serve_length cap content received
      have hpos : 0 < (serve cap content received).length := by
        rw [hlen]; omega
      rw [ih (received + (serve cap content received).length) (by omega)]
      exact chunk_then_rest cap content received
    · have : content.drop received = [] := List.drop_of_length_le (by omega)
      simp [hlt, this]

/-- D-01: enough requests (one per byte is always enough) return the whole file. -/
theorem download_is_the_file (cap : Nat) (hcap : 0 < cap) (content : List α) :
    reassemble cap content content.length 0 = content := by
  have h := reassemble_eq_drop cap hcap content content.length 0 (by omega)
  simpa using h

/--
The check the client applies to every later `Content-Range: bytes start-end/total`:
it must start where the client is, repeat the first response's total, and not
end before it starts.
-/
def accepts (received total start «end» total' : Nat) : Prop :=
  start = received ∧ total' = total ∧ received ≤ «end»

/-- D-02: an accepted range strictly advances the offset. -/
theorem accepted_range_advances {received total start e total' : Nat}
    (h : accepts received total start e total') : received < e + 1 := by
  obtain ⟨_, _, h3⟩ := h
  omega

end RangedDownload
