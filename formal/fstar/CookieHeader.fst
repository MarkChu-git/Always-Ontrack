(*
  The Cookie header sign-out and silent renewal send.

  Model of `refreshCookieHeader` in src/lib/api.ts:

      refresh_token=<token without ; CR LF>; username=<user without ; CR LF>

  Characters are their code points. Catalogue ids are in formal/INVARIANTS.md.

  C-01  Whatever the stored values hold, the header has exactly one `;`
        (the separator the client wrote) and no CR or LF: a stored value can
        neither add a cookie pair nor start a new header line.
  C-02  A value without those three characters is sent unchanged.
*)
module CookieHeader

open FStar.List.Tot

let semicolon : nat = 59
let cr : nat = 13
let lf : nat = 10

let breaks_framing (c: nat) : bool = c = semicolon || c = cr || c = lf

let rec strip (s: list nat) : list nat =
  match s with
  | [] -> []
  | c :: rest -> if breaks_framing c then strip rest else c :: strip rest

(* "refresh_token=" and "; username=" as code points. *)
let prefix : list nat = [114; 101; 102; 114; 101; 115; 104; 95; 116; 111; 107; 101; 110; 61]
let separator : list nat = [59; 32; 117; 115; 101; 114; 110; 97; 109; 101; 61]

let header (token user: list nat) : list nat =
  prefix @ strip token @ separator @ strip user

let rec strip_has_none (s: list nat) (c: nat)
  : Lemma (requires breaks_framing c) (ensures count c (strip s) = 0)
  = match s with
    | [] -> ()
    | _ :: rest -> strip_has_none rest c

let rec count_append (c: nat) (a b: list nat)
  : Lemma (ensures count c (a @ b) = count c a + count c b)
  = match a with
    | [] -> ()
    | _ :: rest -> count_append c rest b

let count_header (c: nat) (token user: list nat)
  : Lemma (requires breaks_framing c)
          (ensures count c (header token user) = count c prefix + count c separator)
  = strip_has_none token c;
    strip_has_none user c;
    count_append c separator (strip user);
    count_append c (strip token) (separator @ strip user);
    count_append c prefix (strip token @ separator @ strip user)

(* C-01 *)
let header_framing (token user: list nat)
  : Lemma (ensures count semicolon (header token user) = 1 /\
                   count cr (header token user) = 0 /\
                   count lf (header token user) = 0)
  = count_header semicolon token user;
    count_header cr token user;
    count_header lf token user;
    assert_norm (count semicolon prefix = 0 /\ count semicolon separator = 1);
    assert_norm (count cr prefix = 0 /\ count cr separator = 0);
    assert_norm (count lf prefix = 0 /\ count lf separator = 0)

(* C-02 *)
let rec strip_keeps_clean_values (s: list nat)
  : Lemma (requires forall c. mem c s ==> not (breaks_framing c)) (ensures strip s == s)
  = match s with
    | [] -> ()
    | _ :: rest -> strip_keeps_clean_values rest
