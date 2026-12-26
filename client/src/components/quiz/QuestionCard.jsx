import { motion } from 'framer-motion';
import './Quiz.css';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export function QuestionCard({ question, number, selected, onSelect }) {
  return (
    <motion.div
      className="question card"
      key={question.id}
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -40 }}
      transition={{ duration: 0.3 }}
    >
      <span className="question-number mono">Q{number}</span>
      <h2 className="question-text">{question.text}</h2>
      <div className="choices" role="group" aria-label="Answer choices">
        {question.choices.map((choice, i) => {
          const isSelected = selected === choice;
          return (
            <motion.button
              key={choice}
              type="button"
              className={`choice${isSelected ? ' selected' : ''}`}
              onClick={() => onSelect(choice)}
              whileHover={{ scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 * i }}
            >
              <span className="choice-letter mono">{LETTERS[i]}</span>
              <span className="choice-text">{choice}</span>
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
}
