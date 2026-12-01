import { useNavigate } from 'react-router-dom';
import NavBar from '../../components/NavBar';
import { getToken } from '../../api';
import './index.css';
import img1 from '../../assets/images/Image(1).jpg';
import img2 from '../../assets/images/Image(2).jpg';
import img3 from '../../assets/images/Image(3).jpg';

function HomeScreen() {
  const navigate = useNavigate();

  const handleGetStarted = () => {
    if (getToken()) {
      navigate('/dashboard');
    } else {
      navigate('/login');
    }
  };

  return (
    <>
      <NavBar />
      <div id="headers">
        <div id="head">
          <h1>Connect. <br /> Belong. <br /> Thrive.</h1>
        </div>
        <div id="card">
          <div id="cards">
            <img src={img1} alt="Sports community 1" />
            <img src={img2} alt="Sports community 2" />
            <img src={img3} alt="Sports community 3" />
          </div>
        </div>
      </div>
      <button id="redirect" onClick={handleGetStarted}>
        {getToken() ? "Go to Dashboard" : "Get Started"}
      </button>
    </>
  );
}

export default HomeScreen;
