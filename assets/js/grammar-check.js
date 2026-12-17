/* Progressive enhancement for the published, static Arabic grammar mini-checks.
   No Learn application dependency, persistence, analytics, cookies, or network calls. */
(() => {
  "use strict";

  const normalize = (value) => String(value || "").normalize("NFC").replace(/\s+/g, " ").trim();
  const directChild = (parent, selector) => Array.from(parent.children).find((child) => child.matches(selector)) || null;
  const makeButton = (label, className, dataName) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = label;
    if (dataName) button.setAttribute(dataName, "");
    return button;
  };

  function explanationCopy(details) {
    const source = details.querySelector("p");
    if (!source) return null;
    const copy = source.cloneNode(true);
    const answer = copy.querySelector("b");
    if (!answer) return null;
    answer.remove();

    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue.trim()) {
        node.nodeValue = node.nodeValue.replace(/^\s*[—–-]\s*/, "");
        break;
      }
    }
    if (!normalize(copy.textContent)) return null;
    return copy;
  }

  function prepareQuestion(question) {
    const prompt = directChild(question, "p[data-gcheck-prompt]");
    const fallbackChoices = directChild(question, "ul[data-gcheck-fallback-choices]");
    const fallbackAnswer = directChild(question, "details[data-gcheck-fallback-answer]");
    if (!prompt || !normalize(prompt.textContent) || !fallbackChoices || !fallbackAnswer) return null;

    const choiceItems = Array.from(fallbackChoices.children);
    const rawAnswerIndex = question.getAttribute("data-answer-index");
    if (rawAnswerIndex === null || !/^(?:0|1|2|3)$/.test(rawAnswerIndex)) return null;
    const answerIndex = Number(rawAnswerIndex);
    if (choiceItems.length !== 4 || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= choiceItems.length) return null;
    if (choiceItems.some((item) => !normalize(item.textContent))) return null;

    const staticAnswer = fallbackAnswer.querySelector("b");
    if (!staticAnswer || normalize(staticAnswer.textContent) !== normalize(choiceItems[answerIndex].textContent)) return null;
    const explanation = explanationCopy(fallbackAnswer);
    if (!explanation) return null;

    // Clone each existing choice's child DOM so Arabic spans, lang/dir attributes and inline markup survive.
    // Use a DIV like the existing Learn answer renderer, avoiding list markers and default UL indentation.
    const options = document.createElement("div");
    options.className = "lx-opts";
    options.setAttribute("data-gcheck-options", "");
    options.setAttribute("role", "group");
    options.setAttribute("aria-label", "Answer choices");
    if (!prompt.id) prompt.id = `gcheck-prompt-${question.getAttribute("data-question-index") || "0"}`;
    options.setAttribute("aria-labelledby", prompt.id);

    const feedback = document.createElement("div");
    feedback.className = "lx-fb lx-gcheck-feedback";
    feedback.id = `gcheck-feedback-${question.getAttribute("data-question-index") || "0"}`;
    feedback.setAttribute("data-gcheck-feedback", "");
    feedback.setAttribute("role", "status");
    feedback.setAttribute("aria-live", "polite");
    feedback.setAttribute("aria-atomic", "true");

    const buttons = choiceItems.map((item, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lx-opt";
      button.setAttribute("data-gcheck-choice", String(index));
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-describedby", feedback.id);
      Array.from(item.childNodes).forEach((node) => button.appendChild(node.cloneNode(true)));
      options.appendChild(button);
      return button;
    });

    const correctMarkup = document.createElement("span");
    correctMarkup.className = "lx-gcheck-answer";
    Array.from(choiceItems[answerIndex].childNodes).forEach((node) => correctMarkup.appendChild(node.cloneNode(true)));

    const retry = makeButton("Try this question again", "lx-btn lx-btn-alt lx-gcheck-retry", "data-gcheck-retry");
    retry.hidden = true;
    retry.style.display = "none";

    // Complete all validation and detached construction before hiding the usable static fallback.
    fallbackChoices.after(options, feedback, retry);
    fallbackChoices.hidden = true;
    fallbackAnswer.hidden = true;

    return {
      element: question,
      answerIndex,
      correctMarkup,
      explanation,
      buttons,
      feedback,
      retry,
      attempted: false,
      correct: null,
      lastChoice: 0
    };
  }

  function enhance(section) {
    if (section.hasAttribute("data-gcheck-enhanced")) return;
    const tools = section.querySelector("[data-gcheck-tools]");
    const score = section.querySelector("[data-gcheck-score]");
    const reset = section.querySelector("[data-gcheck-reset]");
    if (!tools || !score || !reset) return;

    const questionNodes = Array.from(section.querySelectorAll("li[data-gcheck-question]"));
    const records = questionNodes.map(prepareQuestion).filter(Boolean);
    if (!records.length) return;

    const byElement = new Map(records.map((record) => [record.element, record]));
    const updateScore = () => {
      const attempted = records.filter((record) => record.attempted).length;
      const correct = records.filter((record) => record.correct === true).length;
      score.textContent = `Score: ${correct} correct out of ${attempted} attempted.`;
    };

    const restoreQuestion = (record) => {
      record.attempted = false;
      record.correct = null;
      record.feedback.replaceChildren();
      record.retry.hidden = true;
      record.retry.style.display = "none";
      record.buttons.forEach((button) => {
        button.disabled = false;
        button.classList.remove("is-right", "is-wrong");
        button.setAttribute("aria-pressed", "false");
      });
    };

    section.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;

      const choice = target.closest("button[data-gcheck-choice]");
      if (choice && section.contains(choice)) {
        const question = choice.closest("li[data-gcheck-question]");
        const record = question && byElement.get(question);
        if (!record || record.correct !== null) return;
        const selected = Number(choice.getAttribute("data-gcheck-choice"));
        if (!Number.isInteger(selected) || selected < 0 || selected >= record.buttons.length) return;

        record.lastChoice = selected;
        record.attempted = true;
        record.correct = selected === record.answerIndex;
        record.buttons.forEach((button, index) => {
          button.disabled = true;
          button.setAttribute("aria-pressed", index === selected ? "true" : "false");
          if (index === record.answerIndex) button.classList.add("is-right");
          if (index === selected && selected !== record.answerIndex) button.classList.add("is-wrong");
        });

        const result = document.createElement("p");
        result.className = record.correct ? "lx-ok" : "lx-bad";
        result.appendChild(document.createTextNode(record.correct ? "✓ Correct. " : "✗ Not quite. The correct answer is: "));
        result.appendChild(record.correctMarkup.cloneNode(true));
        const explanation = document.createElement("div");
        explanation.className = "lx-gcheck-explanation";
        explanation.appendChild(record.explanation.cloneNode(true));
        record.feedback.replaceChildren(result, explanation);
        record.retry.hidden = false;
        record.retry.style.removeProperty("display");
        updateScore();
        record.retry.focus();
        return;
      }

      const retry = target.closest("button[data-gcheck-retry]");
      if (retry && section.contains(retry)) {
        const question = retry.closest("li[data-gcheck-question]");
        const record = question && byElement.get(question);
        if (!record) return;
        restoreQuestion(record);
        updateScore();
        record.buttons[Math.min(record.lastChoice, record.buttons.length - 1)]?.focus();
        return;
      }

      const resetButton = target.closest("button[data-gcheck-reset]");
      if (resetButton && section.contains(resetButton)) {
        records.forEach(restoreQuestion);
        updateScore();
        records[0].buttons[0]?.focus();
      }
    });

    tools.hidden = false;
    section.setAttribute("data-gcheck-enhanced", "true");
    updateScore();
  }

  function start() {
    document.querySelectorAll("section[data-gcheck]").forEach(enhance);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
